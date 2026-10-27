import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VerifyExitDocument from '../VerifyExitDocument';

const h = vi.hoisted(() => ({ verifyExitDocument: vi.fn() }));
vi.mock('../../services/exitDocumentService', () => ({ verifyExitDocument: h.verifyExitDocument }));

const RESULT = {
  document_number: 'BS-2026-000012',
  status: 'valid',
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  container_number: 'MSCU1234567',
  destination_name: 'CAMRAIL Bonabéri',
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/verification/BS-2026-000012/ABCDEFGH2345']}>
        <Routes>
          <Route path="/verification/:number/:code" element={<VerifyExitDocument />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.verifyExitDocument.mockResolvedValue(RESULT);
});

describe('VerifyExitDocument', () => {
  it('confirms a genuine, valid slip and shows only the essentials', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Bon authentique et valide' })).toBeInTheDocument();
    expect(h.verifyExitDocument).toHaveBeenCalledWith('BS-2026-000012', 'ABCDEFGH2345');
    expect(screen.getByText('BS-2026-000012')).toBeInTheDocument();
    expect(screen.getByText('MSCU1234567')).toBeInTheDocument();
    expect(screen.getByText('CAMRAIL Bonabéri')).toBeInTheDocument();
    expect(screen.getByText('20/10/2026 10:30')).toBeInTheDocument();
    expect(screen.queryByText('ABCDEFGH2345')).not.toBeInTheDocument();
  });

  it('warns about a genuine but cancelled slip, with the date of the cancellation', async () => {
    h.verifyExitDocument.mockResolvedValue({ ...RESULT, status: 'cancelled', cancelled_at: '2026-10-21T08:00:00.000Z' });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Bon authentique mais ANNULÉ' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('il n’est plus valable');
    expect(screen.getByText('21/10/2026 09:00')).toBeInTheDocument();
  });

  it('says the slip is not found (possibly forged) for a wrong number or code', async () => {
    h.verifyExitDocument.mockRejectedValue(Object.assign(new Error('Bon introuvable ou code de vérification incorrect.'), { status: 404 }));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Bon introuvable' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('falsifié');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('offers a retry when the server does not answer', async () => {
    // La page réessaie deux fois d'elle-même avant d'abandonner : trois échecs, puis la personne réessaie.
    const down = () => Promise.reject(new Error('Impossible de joindre le serveur.'));
    h.verifyExitDocument.mockImplementationOnce(down).mockImplementationOnce(down).mockImplementationOnce(down);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Vérification impossible' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { name: 'Bon authentique et valide' })).toBeInTheDocument();
  });

  it('shows a skeleton while checking', () => {
    h.verifyExitDocument.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('is available in English', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Bon authentique et valide' });

    await userEvent.click(screen.getByRole('button', { name: 'English' }));

    expect(await screen.findByRole('heading', { name: 'Genuine and valid slip' })).toBeInTheDocument();
  });
});
