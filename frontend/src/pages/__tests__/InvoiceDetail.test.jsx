import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import InvoiceDetail from '../InvoiceDetail';
import LocationProbe from '../../test/LocationProbe';

const { useAuth, showToast, useInvoice, cancelMutate, fetchInvoicePdf, downloadBlob } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  useInvoice: vi.fn(),
  cancelMutate: vi.fn(),
  fetchInvoicePdf: vi.fn(),
  downloadBlob: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({ useInvoice, useCancelInvoice: () => ({ mutate: cancelMutate, isPending: false }) }));
vi.mock('../../services/billingService', () => ({ fetchInvoicePdf }));
vi.mock('../../utils/pdfFiles', async (original) => ({ ...(await original()), downloadBlob, printBlob: vi.fn() }));

const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const INVOICE = {
  id: 30,
  number: 'SPC2600001',
  kind: 'principale',
  status: 'emise',
  is_specimen: true,
  issued_on: '2026-11-10',
  issued_by_name: 'Awa Manager',
  prestations_ht: 50000,
  vat_amount: 9625,
  prestations_ttc: 59625,
  debours: 9880593,
  cautions: 0,
  gross_total: 9940218,
  provisions: 0,
  net_to_pay: 9940218,
  file: { id: 4, number: 'DEB2600004', status: 'facture' },
  snapshot: {
    issuer: { company_name: 'SOBRO SARL', is_example: true },
    client: { id: 7, code: 'CLI0007', name: 'KREW', niu: 'M012345678901B', rccm: 'RC/DLA/2020/B/1' },
    vat: { effective_rate: 19.25 },
    start_date: '2027-01-01',
  },
  lines: [
    { id: 1, position: 1, label: 'Liquidation', nature: 'prestation', quantity: 2, unit_price: 25000, amount: 50000 },
    { id: 2, position: 2, label: 'Droits de douane', nature: 'debours', quantity: 1, amount: 9880593, third_party_name: 'Trésor public', receipt_type: 'quittance_tresor', receipt_ref: 'QT-118', receipt_date: '2026-11-08' },
  ],
};

const mockInvoice = (invoice = INVOICE, state = {}) =>
  useInvoice.mockReturnValue({ data: invoice, isLoading: false, isError: false, error: null, refetch: vi.fn(), ...state });

function renderPage(entry = '/facturation/factures/30') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/facturation/factures/:id" element={<><InvoiceDetail /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser(['invoices:read', 'invoices:cancel']);
  mockInvoice();
});

describe('InvoiceDetail — fiche de la facture', () => {
  it('shows the number, status, specimen mark, kind, issuer and the file', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'SPC2600001' })).toBeInTheDocument();
    expect(screen.getAllByText('Émise').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Spécimen').length).toBeGreaterThan(0);
    expect(screen.getByText('Spécimen — sans valeur')).toBeInTheDocument();
    expect(screen.getByText(/l’identité légale d’exemple de FORTRANS/)).toBeInTheDocument();
    expect(screen.getByText(/Émise le 10\/11\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dossier DEB2600004' })).toHaveAttribute('href', '/facturation/dossiers/4');
  });

  it('lists the frozen lines and the totals in the order of the formula', () => {
    renderPage();
    const services = screen.getByRole('region', { name: /Prestations/ });
    const outlays = screen.getByRole('region', { name: /Débours/ });
    const totals = screen.getByRole('region', { name: 'Montants' });

    expect(within(services).getAllByText('Liquidation').length).toBeGreaterThan(0);
    expect(within(outlays).getAllByText(/QT-118/).length).toBeGreaterThan(0);
    expect(within(totals).getByText('TVA 19,25 %')).toBeInTheDocument();
    expect(within(totals).getByText('Net à payer')).toBeInTheDocument();
    expect(within(totals).getAllByText(hasText('9 940 218 FCFA')).length).toBe(2);
    expect(screen.queryByRole('region', { name: /Cautions/ })).not.toBeInTheDocument();
  });

  it('shows how the file is paid, with its booking (the invoice in its context)', () => {
    mockInvoice({
      ...INVOICE,
      file: {
        ...INVOICE.file,
        booking: { id: 1424, booking_number: 'DLA7761614' },
        payment: { status: 'partiel', invoiced: 185400, paid: 150000, balance: 35400, to_refund: 0 },
      },
    });
    renderPage();
    const settlement = screen.getByRole('region', { name: 'Règlement du dossier' });

    expect(within(settlement).getByText('Partiellement réglé')).toBeInTheDocument();
    expect(within(settlement).getByText('Toutes les factures du dossier DEB2600004.')).toBeInTheDocument();
    expect(within(settlement).getByText(hasText('150 000 FCFA'))).toBeInTheDocument();
    expect(within(settlement).getByText(hasText('35 400 FCFA'))).toBeInTheDocument();
    expect(within(settlement).getByRole('link', { name: 'DLA7761614' })).toHaveAttribute('href', '/bookings/1424');
    expect(within(settlement).getByRole('link', { name: /Voir les encaissements/ })).toHaveAttribute('href', '/facturation/dossiers/4');
  });

  it('says there is nothing to settle on a cancelled file without payment', () => {
    mockInvoice({ ...INVOICE, file: { ...INVOICE.file, booking: null, payment: { status: null, invoiced: 0, paid: 0, balance: 0, to_refund: 0 } } });
    renderPage();
    const settlement = screen.getByRole('region', { name: 'Règlement du dossier' });

    expect(within(settlement).getByText('Sans booking')).toBeInTheDocument();
    expect(within(settlement).getByText('Rien à régler.')).toBeInTheDocument();
  });

  it('shows the client as frozen at issue', () => {
    renderPage();
    const client = screen.getByRole('region', { name: 'Client' });
    expect(within(client).getByRole('link', { name: 'KREW' })).toHaveAttribute('href', '/clients/7');
    expect(within(client).getByText('M012345678901B')).toBeInTheDocument();
  });

  it('downloads the PDF under its number', async () => {
    const blob = new Blob(['%PDF']);
    fetchInvoicePdf.mockResolvedValue(blob);
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger la facture SPC2600001 en PDF' }));
    expect(fetchInvoicePdf).toHaveBeenCalledWith('30');
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'facture-SPC2600001.pdf');
  });

  it('lets the admin cancel with a reason of at least 5 characters', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la facture' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Motif d’annulation'), 'Erreur de client');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler la facture' }));
    expect(cancelMutate).toHaveBeenCalledWith({ id: 30, reason: 'Erreur de client' }, expect.any(Object));
  });

  it('offers no cancellation to the others, nor on a cancelled invoice, which shows why', () => {
    asUser(['invoices:read', 'invoices:issue']);
    const { unmount } = renderPage();
    expect(screen.queryByRole('button', { name: 'Annuler la facture' })).not.toBeInTheDocument();
    unmount();

    asUser(['invoices:read', 'invoices:cancel']);
    mockInvoice({ ...INVOICE, status: 'annulee', cancelled_at: '2026-11-12T09:30:00Z', cancel_reason: 'Erreur de client', cancelled_by_name: 'Admin' });
    renderPage();
    expect(screen.getByText('Erreur de client')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler la facture' })).not.toBeInTheDocument();
  });

  it('says to refund the client when the net is negative', () => {
    mockInvoice({ ...INVOICE, provisions: 10000000, net_to_pay: -59782 });
    renderPage();
    const totals = screen.getByRole('region', { name: 'Montants' });
    expect(within(totals).getByText('À rembourser au client')).toBeInTheDocument();
    expect(within(totals).getByText(hasText('59 782 FCFA'))).toBeInTheDocument();
  });

  it('shows a not-found screen, without calling the API for an invalid identifier', () => {
    mockInvoice(undefined, { isError: true, error: Object.assign(new Error('Facture introuvable.'), { status: 404 }) });
    const { unmount } = renderPage();
    expect(screen.getByRole('heading', { name: 'Facture introuvable' })).toBeInTheDocument();
    unmount();
    renderPage('/facturation/factures/abc');
    expect(useInvoice).toHaveBeenLastCalledWith(null);
  });
});
