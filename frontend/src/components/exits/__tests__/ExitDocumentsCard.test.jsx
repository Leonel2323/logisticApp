import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExitDocumentsCard from '../ExitDocumentsCard';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({ useExitDocuments: vi.fn(), refetch: vi.fn() }));

vi.mock('../../../hooks/useExitDocuments', () => ({ useExitDocuments: h.useExitDocuments }));
vi.mock('../ExitDocumentActions', () => ({
  default: ({ document, onShare }) => (
    <div>
      <span>actions {document.document_number}</span>
      {onShare && <button onClick={onShare}>partager {document.document_number}</button>}
    </div>
  ),
}));
vi.mock('../ShareDialog', () => ({ default: ({ open, document }) => (open ? <div role="dialog" aria-label="stub-share">{document.document_number}</div> : null) }));

const VALID = {
  id: 9,
  document_number: 'BS-2026-000012',
  destination_type: 'client',
  destination_name: 'CAMRAIL Bonabéri',
  reason: 'livraison',
  vessel_name: null,
  processed: false,
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  snapshot: { issuer: { name: 'Aline Mbarga' } },
};
const CANCELLED = {
  ...VALID,
  id: 8,
  document_number: 'BS-2026-000011',
  reason: 'export',
  vessel_name: 'MSC Anna',
  voyage_number: '045E',
  processed: true,
  cancelled_at: '2026-10-19T08:00:00.000Z',
  cancel_reason: 'Sortie saisie par erreur',
};

const state = (patch) => h.useExitDocuments.mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null, refetch: h.refetch, ...patch });

beforeEach(() => {
  vi.clearAllMocks();
  state({ data: [VALID, CANCELLED] });
});

describe('ExitDocumentsCard', () => {
  it('reads the slips of the container', () => {
    render(<ExitDocumentsCard containerId={5} />);
    expect(h.useExitDocuments).toHaveBeenCalledWith(5);
  });

  it('lists each slip: number, status, destination, kind of place, reason, date and author', () => {
    render(<ExitDocumentsCard containerId={5} />);

    const items = within(screen.getByRole('list', { name: 'Bons de sortie du conteneur' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('BS-2026-000012');
    expect(items[0]).toHaveTextContent('Valide');
    expect(items[0]).toHaveTextContent('Vers CAMRAIL Bonabéri');
    expect(items[0]).toHaveTextContent('Client / chargeur');
    expect(items[0]).toHaveTextContent('Livraison');
    expect(items[0]).toHaveTextContent('Non traité à la sortie');
    expect(items[0]).toHaveTextContent('Émis le 20/10/2026 10:30 · par Aline Mbarga');
    expect(screen.getByText('2 bons')).toBeInTheDocument();
  });

  it('keeps a cancelled slip, marked in words, with when and why, and the vessel of an export', () => {
    render(<ExitDocumentsCard containerId={5} />);

    const cancelled = screen.getAllByRole('listitem')[1];
    expect(cancelled).toHaveTextContent('Annulé');
    expect(cancelled).toHaveTextContent('Annulé le 19/10/2026 09:00');
    expect(cancelled).toHaveTextContent('Motif : Sortie saisie par erreur');
    expect(cancelled).toHaveTextContent('Export (embarquement) (MSC Anna 045E)');
    expect(cancelled).toHaveTextContent('Traité à la sortie');
  });

  it('shares a slip through the dialog, only for who may share', async () => {
    const { rerender } = render(<ExitDocumentsCard containerId={5} />);
    expect(screen.queryByRole('button', { name: /^partager/ })).not.toBeInTheDocument();

    rerender(<ExitDocumentsCard containerId={5} canShare />);
    await userEvent.click(screen.getByRole('button', { name: 'partager BS-2026-000012' }));

    expect(screen.getByRole('dialog', { name: 'stub-share' })).toHaveTextContent('BS-2026-000012');
  });

  it('explains an empty list', () => {
    state({ data: [] });
    render(<ExitDocumentsCard containerId={5} />);

    expect(screen.getByText('Aucun bon de sortie')).toBeInTheDocument();
    expect(screen.getByText('0 bon')).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    state({ isLoading: true });
    render(<ExitDocumentsCard containerId={5} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the error with a retry', async () => {
    state({ isError: true, error: new Error('Impossible de joindre le serveur.') });
    render(<ExitDocumentsCard containerId={5} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('speaks English', async () => {
    await i18n.changeLanguage('en');
    render(<ExitDocumentsCard containerId={5} />);

    expect(screen.getByRole('heading', { name: 'Exit slips' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('To CAMRAIL Bonabéri');
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Cancelled on 19/10/2026 09:00');
    expect(screen.getByText('2 slips')).toBeInTheDocument();
  });
});
