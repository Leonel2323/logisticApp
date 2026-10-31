import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import BillingFileDetail from '../BillingFileDetail';
import LocationProbe from '../../test/LocationProbe';

const { useAuth, showToast, useBillingFile, cancelMutate, removeMutate } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  useBillingFile: vi.fn(),
  cancelMutate: vi.fn(),
  removeMutate: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useBillingFile,
  useCancelBillingFile: () => ({ mutate: cancelMutate, isPending: false }),
  useRemoveFileLine: () => ({ mutate: removeMutate, isPending: false }),
  useCreateReceipt: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReverseReceipt: () => ({ mutate: vi.fn(), isPending: false }),
}));
// Les fenêtres de ligne et d'émission ont leurs propres tests.
vi.mock('../../components/billing/BillingLineDialog', () => ({
  default: ({ open, group, line }) => (open ? <div role="dialog" aria-label={`ligne ${group} ${line?.label ?? 'nouvelle'}`} /> : null),
}));
vi.mock('../../components/billing/IssueInvoiceDialog', () => ({
  default: ({ open, file }) => (open ? <div role="dialog" aria-label={`émission ${file.number}`} /> : null),
}));

const STAFF = ['billing:read', 'billing:create', 'billing:update'];
const MANAGER = [...STAFF, 'billing:cancel', 'invoices:read', 'invoices:issue'];
const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const FILE = {
  id: 4,
  number: 'DEB2600004',
  status: 'ouvert',
  opened_on: '2026-11-10',
  legacy_ref: 'DEB2500558',
  bl_number: 'MEDU1234567',
  vessel: 'MSC ANNA',
  taxable_value: 1500000,
  client: { id: 7, code: 'CLI0007', name: 'KREW' },
  booking: { id: 9, booking_number: 'ZU1400003', deleted_at: null },
  containers: [{ id: 5, container_number: 'MSCU1234565' }],
  lines: [
    { id: 1, label: 'Liquidation', nature: 'prestation', quantity: 1, unit_price: 50000, estimated_amount: 40000, actual_amount: 50000, justified: true },
    {
      id: 2,
      label: 'Droits de douane',
      nature: 'debours',
      third_party_name: 'Trésor public',
      estimated_amount: null,
      actual_amount: 9880593,
      receipt_type: 'quittance_tresor',
      receipt_ref: 'QT-118',
      receipt_date: '2026-11-08',
      paid_from: 'banque',
      justified: true,
    },
    { id: 3, label: 'Caution conteneur', nature: 'caution', third_party_name: 'Maersk Cameroun', estimated_amount: 20000, actual_amount: null, justified: false },
  ],
  summary: {
    lines_count: 3,
    estimated: { prestation: 40000, debours: 0, caution: 20000, total: 60000 },
    actual: { prestation: 50000, debours: 9880593, caution: 0, total: 9930593 },
    variance: 10000,
    pending: { count: 1, estimated: 20000 },
    totals: { prestations_ht: 50000, vat_amount: 9625, prestations_ttc: 59625, debours: 9880593, cautions: 0, gross_total: 9940218, provisions: 0, net_to_pay: 9940218 },
  },
  vat: { base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 },
};

const mockFile = (file = FILE, state = {}) =>
  useBillingFile.mockReturnValue({ data: file, isLoading: false, isError: false, error: null, refetch: vi.fn(), ...state });

function renderPage(entry = '/facturation/dossiers/4') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/facturation/dossiers/:id"
          element={
            <>
              <BillingFileDetail />
              <LocationProbe />
            </>
          }
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser(MANAGER);
  mockFile();
});

describe('BillingFileDetail — fiche du dossier', () => {
  it('shows the receipts and the payment situation of an invoiced file', () => {
    mockFile({
      ...FILE,
      status: 'facture',
      receipts: [{ id: 3, kind: 'reglement', amount: 200000, received_on: '2026-11-12', method: 'virement', reference: 'VIR-77', reversed_at: null }],
      payment: { status: 'partiel', invoiced: 1000000, paid: 200000, balance: 800000, to_refund: 0 },
    });
    renderPage();

    const section = screen.getByRole('region', { name: /Encaissements/ });
    expect(within(section).getByText('Partiellement réglé')).toBeInTheDocument();
    expect(within(section).getByText('VIR-77', { exact: false })).toBeInTheDocument();
  });

  it('shows the header like the DEB statement: number, status, client, opening date, former number', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'DEB2600004' })).toBeInTheDocument();
    expect(screen.getAllByText('Ouvert').length).toBeGreaterThan(0);
    expect(screen.getByText(/Ouvert le 10\/11\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'KREW' })).toHaveAttribute('href', '/clients/7');
    expect(screen.getByRole('link', { name: 'ZU1400003' })).toHaveAttribute('href', '/bookings/9');
    expect(screen.getByRole('link', { name: 'MSCU1234565' })).toHaveAttribute('href', '/containers/5');
  });

  it('shows the position: estimated, justified actual, variance, pending documents and the invoice estimate', () => {
    renderPage();
    const position = screen.getByRole('region', { name: 'Situation du dossier' });

    expect(within(position).getByText(hasText('9 930 593 FCFA'))).toBeInTheDocument();
    expect(within(position).getByText(hasText('+10 000 FCFA'))).toBeInTheDocument();
    expect(within(position).getByText('1 ligne attend sa pièce justificative')).toBeInTheDocument();
    expect(within(position).getByText('TVA 19,25 %')).toBeInTheDocument();
    expect(within(position).getByText(hasText('9 940 218 FCFA'))).toBeInTheDocument();
  });

  it('colours a variance red above the estimate and green below it, the sign saying it too', () => {
    mockFile({
      ...FILE,
      lines: [
        { ...FILE.lines[0], estimated_amount: 40000, actual_amount: 50000 },
        { ...FILE.lines[0], id: 9, label: 'Manutention', estimated_amount: 30000, actual_amount: 25000 },
      ],
      summary: { ...FILE.summary, variance: -5000 },
    });
    renderPage();
    const services = screen.getByRole('region', { name: /Prestations/ });

    within(services).getAllByText(hasText('+10 000 FCFA')).forEach((node) => expect(node).toHaveClass('text-red-700'));
    within(services).getAllByText(hasText('−5 000 FCFA')).forEach((node) => expect(node).toHaveClass('text-emerald-700'));
    const position = screen.getByRole('region', { name: 'Situation du dossier' });
    expect(within(position).getByText(hasText('−5 000 FCFA'))).toHaveClass('text-emerald-700');
  });

  it('lists services and outlays separately, with each receipt or the missing one', () => {
    renderPage();
    const services = screen.getByRole('region', { name: /Prestations/ });
    const outlays = screen.getByRole('region', { name: /Débours et cautions/ });

    expect(within(services).getAllByText('Liquidation').length).toBeGreaterThan(0);
    expect(within(outlays).getAllByText('Quittance du Trésor').length).toBeGreaterThan(0);
    expect(within(outlays).getAllByText(/QT-118/).length).toBeGreaterThan(0);
    expect(within(outlays).getAllByText('Payé par banque').length).toBeGreaterThan(0);
    expect(within(outlays).getAllByText('Montant à venir').length).toBeGreaterThan(0);
  });

  it('opens the line dialog of the right group, to add or to edit', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Ajouter un débours ou une caution' }));
    expect(screen.getByRole('dialog', { name: 'ligne outlay nouvelle' })).toBeInTheDocument();
  });

  it('removes a line after confirmation', async () => {
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Retirer la ligne « Liquidation »' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }));

    expect(removeMutate).toHaveBeenCalledWith({ fileId: 4, lineId: 1 }, expect.any(Object));
  });

  it('cancels the file with a reason of at least 5 characters', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Annuler le dossier' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Motif d’annulation'), 'abc');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler le dossier' }));
    expect(cancelMutate).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText('Motif d’annulation'), ' doublon');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler le dossier' }));
    expect(cancelMutate).toHaveBeenCalledWith({ id: 4, reason: 'abc doublon' }, expect.any(Object));
  });

  it('lets the staff edit but not cancel; a viewer only reads', () => {
    asUser(STAFF);
    const { unmount } = renderPage();
    expect(screen.getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', '/facturation/dossiers/4/modifier');
    expect(screen.queryByRole('button', { name: 'Annuler le dossier' })).not.toBeInTheDocument();
    unmount();

    asUser(['billing:read']);
    renderPage();
    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retirer la ligne/ })).not.toBeInTheDocument();
  });

  it('lets a manager issue the invoice of an open file, never the staff', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Émettre la facture' }));
    expect(screen.getByRole('dialog', { name: 'émission DEB2600004' })).toBeInTheDocument();

    asUser(STAFF);
    renderPage();
    expect(screen.getAllByRole('button', { name: 'Émettre la facture' })).toHaveLength(1);
  });

  it('reopens the issue where it was left, once the client has been completed', () => {
    renderPage({ pathname: '/facturation/dossiers/4', state: { resumeIssue: true, from: '/facturation/dossiers' } });

    expect(screen.getByRole('dialog', { name: 'émission DEB2600004' })).toBeInTheDocument();
    // La reprise est consommée (un rechargement ne rouvre pas la fenêtre) ; l'origine de la fiche reste.
    expect(screen.getByTestId('from')).toHaveTextContent('/facturation/dossiers');
  });

  it('never reopens the issue for an account that cannot issue', () => {
    asUser(STAFF);
    renderPage({ pathname: '/facturation/dossiers/4', state: { resumeIssue: true } });

    expect(screen.queryByRole('dialog', { name: /émission/ })).not.toBeInTheDocument();
  });

  it('freezes the invoiced lines of an invoiced file and takes outlays only, for a complement', async () => {
    mockFile({
      ...FILE,
      status: 'facture',
      lines: [
        { ...FILE.lines[0], invoice_id: 40, invoice_number: 'SPC2600001' },
        { ...FILE.lines[1], invoice_id: 40, invoice_number: 'SPC2600001' },
        { id: 5, label: 'Relevage', nature: 'debours', third_party_name: 'DIT', actual_amount: 1000, receipt_type: 'recu_terminal', receipt_ref: 'T1', justified: true, invoice_id: null },
      ],
      invoices: [{ id: 40, number: 'SPC2600001', kind: 'principale', status: 'emise', is_specimen: true, issued_on: '2026-11-10', gross_total: 9940218 }],
    });
    renderPage();

    expect(screen.getAllByText('Facturée · SPC2600001').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Retirer la ligne « Liquidation »' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retirer la ligne « Droits de douane »' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Retirer la ligne « Relevage »' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Ajouter une prestation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un débours ou une caution' })).toBeInTheDocument();
    expect(screen.getByText(/émettez une facture complémentaire/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler le dossier' })).not.toBeInTheDocument();

    const invoices = screen.getByRole('region', { name: /Factures du dossier/ });
    expect(within(invoices).getByRole('link', { name: 'Ouvrir la facture SPC2600001' })).toHaveAttribute('href', '/facturation/factures/40');
    await userEvent.click(screen.getByRole('button', { name: 'Émettre un complément' }));
    expect(screen.getByRole('dialog', { name: 'émission DEB2600004' })).toBeInTheDocument();
  });

  it('offers no complement while every line of an invoiced file is invoiced', () => {
    mockFile({ ...FILE, status: 'facture', lines: FILE.lines.map((line) => ({ ...line, invoice_id: 40, invoice_number: 'FAC2700001' })), invoices: [] });
    renderPage();
    expect(screen.queryByRole('button', { name: /Émettre/ })).not.toBeInTheDocument();
  });

  it('freezes a cancelled file and shows why', () => {
    mockFile({ ...FILE, status: 'annule', cancel_reason: 'Doublon du dossier DEB2600003', cancelled_at: '2026-11-11T09:30:00Z' });
    renderPage();

    expect(screen.getByText('Doublon du dossier DEB2600003')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler le dossier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter/ })).not.toBeInTheDocument();
  });

  it('shows a not-found screen for an unknown or invalid identifier, without calling the API for an invalid one', () => {
    mockFile(undefined, { isError: true, error: Object.assign(new Error('Dossier introuvable.'), { status: 404 }) });
    const { unmount } = renderPage();
    expect(screen.getByRole('heading', { name: 'Dossier introuvable' })).toBeInTheDocument();
    unmount();

    renderPage('/facturation/dossiers/abc');
    expect(useBillingFile).toHaveBeenLastCalledWith(null);
  });
});
