import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import VerifyInvoice from '../VerifyInvoice';

const h = vi.hoisted(() => ({ verifyInvoice: vi.fn() }));
vi.mock('../../services/billingService', () => ({ verifyInvoice: h.verifyInvoice }));

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const RESULT = {
  number: 'FAC2700001',
  status: 'emise',
  is_specimen: false,
  kind: 'principale',
  issued_on: '2027-01-12',
  cancelled_at: null,
  issuer_name: 'SOBRO SARL',
  client_name: 'KREW',
  file_number: 'DEB2700001',
  gross_total: 9940218,
  net_to_pay: 9940218,
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/verification/facture/FAC2700001/ABCDEFGH2345']}>
        <Routes>
          <Route path="/verification/facture/:number/:code" element={<VerifyInvoice />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.verifyInvoice.mockResolvedValue(RESULT);
});

describe('VerifyInvoice', () => {
  it('confirms a genuine invoice and shows only the essentials', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Facture authentique' })).toBeInTheDocument();
    expect(h.verifyInvoice).toHaveBeenCalledWith('FAC2700001', 'ABCDEFGH2345');
    expect(screen.getByText('Cette facture a bien été émise par SOBRO SARL et reste valable.')).toBeInTheDocument();
    expect(screen.getByText('KREW')).toBeInTheDocument();
    expect(screen.getByText('DEB2700001')).toBeInTheDocument();
    expect(plain(screen.getByText(/9.940.218/).textContent)).toBe('9 940 218 FCFA');
  });

  it('says a specimen has no value', async () => {
    h.verifyInvoice.mockResolvedValue({ ...RESULT, number: 'SPC2600001', is_specimen: true });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Spécimen sans valeur' })).toBeInTheDocument();
  });

  it('says a cancelled invoice is no longer valid', async () => {
    h.verifyInvoice.mockResolvedValue({ ...RESULT, status: 'annulee', cancelled_at: '2027-01-13T10:00:00Z' });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Facture annulée' })).toBeInTheDocument();
    expect(screen.getByText('Annulée le')).toBeInTheDocument();
  });

  it('warns that an unknown number or a wrong code may be a forgery, without retrying', async () => {
    h.verifyInvoice.mockRejectedValue(Object.assign(new Error('Facture introuvable ou code de vérification incorrect.'), { status: 404 }));
    renderPage();
    expect(await screen.findByText('Facture introuvable')).toBeInTheDocument();
    expect(screen.getByText(/peut-être falsifié/)).toBeInTheDocument();
    expect(h.verifyInvoice).toHaveBeenCalledTimes(1);
  });
});
