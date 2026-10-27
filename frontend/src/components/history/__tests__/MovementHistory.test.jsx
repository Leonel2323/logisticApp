import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MovementHistory from '../MovementHistory';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({ fetchPdf: vi.fn(), downloadBlob: vi.fn(), printBlob: vi.fn(), useExitDocuments: vi.fn() }));
vi.mock('../../../services/containerHistoryService', () => ({ fetchContainerHistoryPdf: h.fetchPdf }));
vi.mock('../../../utils/pdfFiles', async (importOriginal) => ({ ...(await importOriginal()), downloadBlob: h.downloadBlob, printBlob: h.printBlob }));
vi.mock('../../../hooks/useExitDocuments', () => ({ useExitDocuments: h.useExitDocuments }));
// Le rapport a ses propres tests : ici, on vérifie quel mouvement il ouvre et la navigation.
vi.mock('../MovementReportDialog', () => ({
  default: ({ open, containerId, movementId, onNavigate, onClose }) =>
    open ? (
      <div role="dialog" aria-label="stub-rapport">
        rapport {containerId}/{movementId}
        <button onClick={() => onNavigate(1)}>stub-aller-1</button>
        <button onClick={onClose}>stub-fermer</button>
      </div>
    ) : null,
}));

const MOVEMENTS = [
  { id: 12, seq: 2, movement_type: 'OUT', movement_datetime: '2026-10-15T09:00:00.000Z', user_full_name: 'Awa Opératrice', vehicle_plate: 'LT123AB', driver_name: 'Paul Ngono', cancelled_at: null, source: 'app' },
  { id: 7, seq: 2, movement_type: 'OUT', movement_datetime: '2026-10-14T10:00:00.000Z', user_full_name: 'Awa Opératrice', vehicle_plate: null, driver_name: null, cancelled_at: '2026-10-14T11:00:00.000Z', source: 'app' },
  { id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-14T07:30:00.000Z', user_full_name: null, vehicle_plate: null, driver_name: null, cancelled_at: null, source: 'migration' },
];
const CONTAINER = { id: 501, container_number: 'MSCU1234567', movements: MOVEMENTS };

function renderCard(container = CONTAINER) {
  render(
    <MemoryRouter>
      <MovementHistory container={container} />
    </MemoryRouter>
  );
  return screen.getByRole('region', { name: 'Historique des mouvements' });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.useExitDocuments.mockReturnValue({ data: [{ id: 9, movement_id: 12, document_number: 'BS-2026-000012', cancelled_at: null }] });
});

describe('MovementHistory', () => {
  it('lists every movement, most recent first, with what it is, when, who, vehicle and driver', () => {
    const card = renderCard();
    const items = within(within(card).getByRole('list', { name: 'Mouvements' })).getAllByRole('listitem');

    expect(card).toHaveTextContent('3 mouvements');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Sortie');
    expect(items[0]).toHaveTextContent('15/10/2026 10:00');
    expect(within(items[0]).getByText('15/10/2026 10:00').closest('time')).toHaveAttribute('datetime', '2026-10-15T09:00:00.000Z');
    expect(items[0]).toHaveTextContent('par Awa Opératrice');
    expect(items[0]).toHaveTextContent('LT123AB');
    expect(items[0]).toHaveTextContent('Paul Ngono');
    expect(items[0]).toHaveTextContent('Bon BS-2026-000012');
    expect(within(items[1]).getByText('Annulé')).toBeInTheDocument();
    expect(items[2]).toHaveTextContent('Arrivée');
    expect(items[2]).toHaveTextContent('Auteur non enregistré');
    expect(within(items[2]).getByText('Repris')).toHaveAttribute('title', 'Mouvement repris de l’ancien historique');
  });

  it('offers one single action per movement: « Voir », named for screen readers', () => {
    const card = renderCard();
    const items = within(within(card).getByRole('list', { name: 'Mouvements' })).getAllByRole('listitem');

    items.forEach((item) => expect(within(item).getAllByRole('button')).toHaveLength(1));
    expect(within(items[0]).getByRole('button', { name: 'Voir le détail : Sortie du 15/10/2026 10:00' })).toHaveTextContent('Voir');
  });

  it('opens the report of the movement, lets it browse the history, and closes it', async () => {
    const card = renderCard();

    await userEvent.click(within(card).getByRole('button', { name: /Sortie du 15\/10\/2026 10:00/ }));
    expect(screen.getByRole('dialog', { name: 'stub-rapport' })).toHaveTextContent('rapport 501/12');

    await userEvent.click(screen.getByRole('button', { name: 'stub-aller-1' }));
    expect(screen.getByRole('dialog', { name: 'stub-rapport' })).toHaveTextContent('rapport 501/1');

    await userEvent.click(screen.getByRole('button', { name: 'stub-fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('downloads or prints the whole history as a PDF in one click', async () => {
    const blob = new Blob(['%PDF-']);
    h.fetchPdf.mockResolvedValue(blob);
    const card = renderCard();

    await userEvent.click(within(card).getByRole('button', { name: 'Télécharger l’historique de MSCU1234567 en PDF' }));
    expect(h.fetchPdf).toHaveBeenCalledWith(501);
    expect(h.downloadBlob).toHaveBeenCalledWith(blob, 'historique-MSCU1234567.pdf');

    await userEvent.click(within(card).getByRole('button', { name: 'Imprimer l’historique de MSCU1234567' }));
    expect(h.printBlob).toHaveBeenCalledWith(blob);
  });

  it('says why the PDF could not be prepared', async () => {
    h.fetchPdf.mockRejectedValue(new Error('Conteneur introuvable.'));
    const card = renderCard();

    await userEvent.click(within(card).getByRole('button', { name: /Télécharger l’historique/ }));
    expect(within(card).getByRole('alert')).toHaveTextContent('Conteneur introuvable.');
  });

  it('explains an empty history, without PDF to download', () => {
    const card = renderCard({ ...CONTAINER, movements: [] });
    expect(card).toHaveTextContent('Aucun mouvement pour l’instant');
    expect(card).toHaveTextContent('0 mouvement');
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  it('is translated', async () => {
    await i18n.changeLanguage('en');
    const card = (() => {
      render(
        <MemoryRouter>
          <MovementHistory container={CONTAINER} />
        </MemoryRouter>
      );
      return screen.getByRole('region', { name: 'Movement history' });
    })();
    expect(card).toHaveTextContent('3 movements');
    expect(within(card).getAllByRole('button', { name: /^View the details/ })).toHaveLength(3);
    await i18n.changeLanguage('fr');
  });
});
