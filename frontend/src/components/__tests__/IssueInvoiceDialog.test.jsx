import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import IssueInvoiceDialog from '../billing/IssueInvoiceDialog';
import LocationProbe from '../../test/LocationProbe';

const { showToast, useInvoicePreview, issueMutate } = vi.hoisted(() => ({ showToast: vi.fn(), useInvoicePreview: vi.fn(), issueMutate: vi.fn() }));

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useInvoicePreview,
  useIssueInvoice: () => ({ mutate: issueMutate, isPending: false }),
}));

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const FILE = { id: 4, number: 'DEB2600004', status: 'ouvert' };
const PREVIEW = {
  file: { id: 4, number: 'DEB2600004', status: 'ouvert', client: { id: 7, name: 'KREW', type: 'imp_exp' } },
  kind: 'principale',
  is_specimen: true,
  series: 'SPC',
  start_date: '2027-01-01',
  vat: { base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 },
  lines: [{ id: 1 }, { id: 2 }],
  totals: { prestations_ht: 50000, vat_amount: 9625, prestations_ttc: 59625, debours: 9880593, cautions: 0, gross_total: 9940218, provisions: 0, net_to_pay: 9940218 },
  blockers: [],
  warnings: [],
};

const mockPreview = (data = PREVIEW, state = {}) =>
  useInvoicePreview.mockReturnValue({ data, isLoading: false, isError: false, error: null, refetch: vi.fn(), ...state });

function renderDialog() {
  const onClose = vi.fn();
  render(
    <MemoryRouter initialEntries={['/facturation/dossiers/4']}>
      <Routes>
        <Route path="*" element={<><IssueInvoiceDialog open file={FILE} onClose={onClose} /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
  return { onClose, dialog: screen.getByRole('dialog') };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPreview();
});

describe('IssueInvoiceDialog', () => {
  it('asks for the preview only while open, and shows the specimen mode, the client and the totals', () => {
    const { dialog } = renderDialog();

    expect(useInvoicePreview).toHaveBeenCalledWith(4, true);
    expect(within(dialog).getByText(/Mode test : ce sera un spécimen \(série SPC\)/)).toBeInTheDocument();
    expect(within(dialog).getByText('Adressée à KREW')).toBeInTheDocument();
    expect(within(dialog).getByText('2 lignes facturées')).toBeInTheDocument();
    expect(within(dialog).getByText('TVA 19,25 %')).toBeInTheDocument();
    expect(within(dialog).getAllByText(hasText('9 940 218 FCFA')).length).toBeGreaterThan(0);
  });

  it('issues the specimen, then opens the invoice', async () => {
    issueMutate.mockImplementation((variables, { onSuccess }) => onSuccess({ id: 30, number: 'SPC2600001' }));
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Émettre le spécimen' }));

    expect(issueMutate).toHaveBeenCalledWith({ fileId: 4, data: { confirm_example_identity: false } }, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Facture SPC2600001 émise.');
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/factures/30');
  });

  it('lists what stops the issue and offers no confirmation', () => {
    mockPreview({
      ...PREVIEW,
      blockers: [
        { code: 'unjustified_lines', lines: [{ id: 2, label: 'Droits de douane' }, { id: 3, label: 'Caution conteneur' }] },
        { code: 'client_identity' },
      ],
    });
    const { dialog } = renderDialog();

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Émission impossible pour l’instant');
    expect(within(dialog).getByText('2 lignes sans pièce justificative :')).toBeInTheDocument();
    expect(within(dialog).getByText('Droits de douane')).toBeInTheDocument();
    expect(within(dialog).getByText('Identité légale du client incomplète : NIU et RCCM requis pour un client « IMP/EXP ».')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Compléter la fiche du client' })).toHaveAttribute('href', '/clients/7/edit');
    expect(within(dialog).getByRole('button', { name: 'Émettre le spécimen' })).toBeDisabled();
  });

  it('sends to the client form with the issue to resume once the client is saved', async () => {
    mockPreview({ ...PREVIEW, blockers: [{ code: 'client_identity' }] });
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('link', { name: 'Compléter la fiche du client' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/7/edit');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/facturation/dossiers/4');
    expect(screen.getByTestId('resume')).toHaveTextContent('reprise : {"resumeIssue":true}');
  });

  it('requires ticking the confirmation while the identity of FORTRANS is an example, then sends it', async () => {
    mockPreview({ ...PREVIEW, is_specimen: false, series: 'FAC', warnings: [{ code: 'example_identity' }] });
    renderDialog();
    const confirm = screen.getByRole('button', { name: 'Émettre la facture' });

    expect(screen.getByText(/Facture réelle \(série FAC\)/)).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /J’ai compris/ }));
    await userEvent.click(confirm);

    expect(issueMutate).toHaveBeenCalledWith({ fileId: 4, data: { confirm_example_identity: true } }, expect.any(Object));
  });

  it('shows a refusal of the server in the dialog', async () => {
    issueMutate.mockImplementation((variables, { onError }) => onError(new Error('Le dossier a changé pendant l’émission : réessayez.')));
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Émettre le spécimen' }));
    expect(screen.getByText('Le dossier a changé pendant l’émission : réessayez.')).toBeInTheDocument();
  });

  it('titles a complement and shows no VAT for it', () => {
    mockPreview({ ...PREVIEW, kind: 'complement_debours', totals: { ...PREVIEW.totals, prestations_ht: 0, vat_amount: 0, prestations_ttc: 0 } });
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Facture complémentaire de débours — DEB2600004' })).toBeInTheDocument();
    expect(screen.queryByText('TVA 19,25 %')).not.toBeInTheDocument();
  });
});
