import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExitDocumentActions from '../ExitDocumentActions';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({ fetchExitDocumentPdf: vi.fn(), downloadBlob: vi.fn(), printBlob: vi.fn() }));

vi.mock('../../../services/exitDocumentService', () => ({ fetchExitDocumentPdf: h.fetchExitDocumentPdf }));
vi.mock('../../../utils/pdfFiles', async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: h.downloadBlob, printBlob: h.printBlob }));

const DOCUMENT = { id: 9, document_number: 'BS-2026-000012', cancelled_at: null };
const PDF = new Blob(['%PDF-'], { type: 'application/pdf' });

beforeEach(() => {
  vi.clearAllMocks();
  h.fetchExitDocumentPdf.mockResolvedValue(PDF);
});

describe('ExitDocumentActions', () => {
  it('downloads the PDF in one click, named after the document', async () => {
    render(<ExitDocumentActions document={DOCUMENT} />);

    await userEvent.click(screen.getByRole('button', { name: 'Télécharger le PDF du bon BS-2026-000012' }));

    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalledWith(PDF, 'bon-de-sortie-BS-2026-000012.pdf'));
    expect(h.fetchExitDocumentPdf).toHaveBeenCalledWith(9);
  });

  it('prints the PDF in one click', async () => {
    render(<ExitDocumentActions document={DOCUMENT} />);

    await userEvent.click(screen.getByRole('button', { name: 'Imprimer le bon BS-2026-000012' }));

    await waitFor(() => expect(h.printBlob).toHaveBeenCalledWith(PDF));
    expect(h.downloadBlob).not.toHaveBeenCalled();
  });

  it('shows the work in progress and blocks a second click', async () => {
    let finish;
    h.fetchExitDocumentPdf.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<ExitDocumentActions document={DOCUMENT} />);

    await userEvent.click(screen.getByRole('button', { name: /Télécharger le PDF du bon/ }));

    expect(screen.getByRole('button', { name: /Télécharger le PDF du bon/ })).toHaveTextContent('Préparation…');
    expect(screen.getByRole('button', { name: /Télécharger le PDF du bon/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Imprimer le bon/ })).toBeDisabled();
    finish(PDF);
    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalledTimes(1));
  });

  it('says what went wrong, in the language of the user, and lets them try again', async () => {
    h.fetchExitDocumentPdf.mockRejectedValueOnce(new Error('Bon de sortie introuvable.'));
    render(<ExitDocumentActions document={DOCUMENT} />);

    await userEvent.click(screen.getByRole('button', { name: /Télécharger le PDF du bon/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Bon de sortie introuvable.');
    await userEvent.click(screen.getByRole('button', { name: /Télécharger le PDF du bon/ }));
    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers « Partager » only when it can, and never for a cancelled document', () => {
    const { rerender } = render(<ExitDocumentActions document={DOCUMENT} />);
    expect(screen.queryByRole('button', { name: /Partager/ })).not.toBeInTheDocument();

    rerender(<ExitDocumentActions document={DOCUMENT} onShare={() => {}} />);
    expect(screen.getByRole('button', { name: 'Partager le bon BS-2026-000012 avec le chauffeur' })).toBeInTheDocument();

    rerender(<ExitDocumentActions document={{ ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z' }} onShare={() => {}} />);
    expect(screen.queryByRole('button', { name: /Partager/ })).not.toBeInTheDocument();
  });

  it('calls onShare', async () => {
    const onShare = vi.fn();
    render(<ExitDocumentActions document={DOCUMENT} onShare={onShare} />);
    await userEvent.click(screen.getByRole('button', { name: /Partager le bon/ }));
    expect(onShare).toHaveBeenCalled();
  });

  it('keeps the visible text inside the accessible name (WCAG label in name)', () => {
    render(<ExitDocumentActions document={DOCUMENT} onShare={() => {}} />);
    [['Télécharger le PDF', /Télécharger le PDF/], ['Imprimer', /Imprimer/], ['Partager', /Partager/]].forEach(([visible, name]) => {
      expect(screen.getByRole('button', { name })).toHaveAccessibleName(expect.stringContaining(visible));
    });
  });

  it('speaks English', async () => {
    await i18n.changeLanguage('en');
    render(<ExitDocumentActions document={DOCUMENT} onShare={() => {}} />);
    expect(screen.getByRole('button', { name: 'Download the PDF of slip BS-2026-000012' })).toHaveTextContent('Download the PDF');
    expect(screen.getByRole('button', { name: 'Print slip BS-2026-000012' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share slip BS-2026-000012 with the driver' })).toBeInTheDocument();
  });
});
