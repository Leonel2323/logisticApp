import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SharedExitDocument from '../SharedExitDocument';
import i18n from '../../i18n';

const h = vi.hoisted(() => ({ getSharedDocument: vi.fn(), fetchSharedPdf: vi.fn(), downloadBlob: vi.fn(), printBlob: vi.fn() }));

vi.mock('../../services/exitDocumentService', () => ({ getSharedDocument: h.getSharedDocument, fetchSharedPdf: h.fetchSharedPdf }));
vi.mock('../../utils/pdfFiles', async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: h.downloadBlob, printBlob: h.printBlob }));

const TOKEN = 'T'.repeat(43);
const DOCUMENT = {
  document_number: 'BS-2026-000012',
  status: 'valid',
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  cancel_reason: null,
  language: 'fr',
  expires_at: '2026-10-23T09:30:00.000Z',
  sections: {
    container: [['Numéro', 'MSCU1234567'], ['Type', '40FT']],
    booking: [['Booking', 'BK-2026-001']],
    destination: [['Lieu', 'CAMRAIL Bonabéri']],
    reason: [['Motif', 'Livraison']],
    transport: [['Véhicule', 'TRSRLT0018'], ['Chauffeur', 'Paul Ngono'], ['Téléphone', '+237655000222']],
    exit: [['Sortie le', '20/10/2026 10:30']],
    notes: 'Conteneur fragile',
  },
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/bon/${TOKEN}`]}>
        <Routes>
          <Route path="/bon/:token" element={<SharedExitDocument />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getSharedDocument.mockResolvedValue(DOCUMENT);
  h.fetchSharedPdf.mockResolvedValue(new Blob(['%PDF-']));
});

describe('SharedExitDocument', () => {
  it('shows the slip to whoever holds the link, with every section, the phone in full and the end of the link', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: 'BS-2026-000012' })).toBeInTheDocument();
    expect(screen.getByText('Bon valide')).toBeInTheDocument();
    expect(screen.getByText(/Lien valable jusqu’au 23\/10\/2026 10:30/)).toBeInTheDocument();
    const transport = screen.getByRole('region', { name: 'Transport' });
    expect(within(transport).getByText('+237655000222')).toBeInTheDocument();
    expect(within(transport).getByText('Paul Ngono')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Conteneur' })).getByText('MSCU1234567')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Observations' })).toHaveTextContent('Conteneur fragile');
  });

  it('asks for the document with the language of the link first', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    expect(h.getSharedDocument).toHaveBeenNthCalledWith(1, TOKEN, {});
  });

  it('adopts the language chosen when the link was created, without reading the slip twice', async () => {
    const english = { ...DOCUMENT, language: 'en', sections: { ...DOCUMENT.sections, container: [['Number', 'MSCU1234567']] } };
    h.getSharedDocument.mockResolvedValue(english);
    renderPage();

    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(await screen.findByText('Valid slip')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Container' })).toBeInTheDocument();
    expect(h.getSharedDocument).toHaveBeenCalledTimes(1);
  });

  it('then follows the reader: another language reads the slip again in that language', async () => {
    const english = { ...DOCUMENT, language: 'en' };
    h.getSharedDocument.mockImplementation(async (_token, options) => (options.lang === 'fr' ? DOCUMENT : english));
    renderPage();
    await screen.findByText('Valid slip');

    await userEvent.click(screen.getByRole('button', { name: 'Français' }));

    await waitFor(() => expect(h.getSharedDocument).toHaveBeenLastCalledWith(TOKEN, { lang: 'fr' }));
    expect(await screen.findByText('Bon valide')).toBeInTheDocument();
  });

  it('downloads and prints the PDF in the language shown', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'Télécharger le PDF' }));
    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'bon-de-sortie-BS-2026-000012.pdf'));
    await userEvent.click(screen.getByRole('button', { name: 'Imprimer' }));
    await waitFor(() => expect(h.printBlob).toHaveBeenCalled());

    expect(h.fetchSharedPdf).toHaveBeenCalledWith(TOKEN, { lang: 'fr' });
  });

  it('says it when the PDF cannot be produced', async () => {
    h.fetchSharedPdf.mockRejectedValue(new Error('Ce lien est invalide, expiré ou a été révoqué.'));
    renderPage();
    await screen.findByRole('heading', { level: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'Télécharger le PDF' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce lien est invalide, expiré ou a été révoqué.');
  });

  it('shows a cancelled slip loud and clear, with the reason', async () => {
    h.getSharedDocument.mockResolvedValue({ ...DOCUMENT, status: 'cancelled', cancelled_at: '2026-10-21T08:00:00.000Z', cancel_reason: 'Erreur de saisie' });
    renderPage();

    expect(await screen.findByText('Bon annulé')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Ce bon n’est plus valable');
    expect(alert).toHaveTextContent('Erreur de saisie');
    expect(screen.queryByText('Bon valide')).not.toBeInTheDocument();
  });

  it('gives the same message for an invalid, expired or revoked link (404), with no retry', async () => {
    h.getSharedDocument.mockRejectedValue(Object.assign(new Error('Ce lien est invalide, expiré ou a été révoqué.'), { status: 404 }));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Ce lien n’est plus valable' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Demandez un nouveau lien');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('offers a retry when the server does not answer', async () => {
    // La page réessaie deux fois d'elle-même avant d'abandonner : trois échecs, puis la personne réessaie.
    const down = () => Promise.reject(Object.assign(new Error('Impossible de joindre le serveur.'), { status: undefined }));
    h.getSharedDocument.mockImplementationOnce(down).mockImplementationOnce(down).mockImplementationOnce(down);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Bon momentanément indisponible' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'BS-2026-000012' })).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    h.getSharedDocument.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('lets the reader change the language', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'English' }));

    expect(await screen.findByText('Valid slip')).toBeInTheDocument();
  });
});
