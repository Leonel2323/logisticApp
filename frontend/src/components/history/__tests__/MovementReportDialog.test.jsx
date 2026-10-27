import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MovementReportDialog from '../MovementReportDialog';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({ useMovementReport: vi.fn(), refetch: vi.fn() }));
vi.mock('../../../hooks/useContainerHistory', () => ({ useMovementReport: h.useMovementReport }));
// Télécharger / imprimer un bon ont leurs propres tests.
vi.mock('../../exits/ExitDocumentActions', () => ({
  default: ({ document, onShare }) => (
    <div>
      actions-bon {document.document_number}
      {onShare && <button onClick={onShare}>stub-partager</button>}
    </div>
  ),
}));
vi.mock('../../exits/ShareDialog', () => ({
  default: ({ open, document, onClose }) =>
    open ? (
      <div role="dialog" aria-label="stub-partage">
        partage {document.document_number}
        <button onClick={onClose}>stub-fermer-partage</button>
      </div>
    ) : null,
}));

const CONTAINER = { id: 501, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN', category: 'reefer', status: 'en_cours', is_processed: false };
const DWELL = { started_at: '2026-10-10T07:00:00Z', ended_at: null, minutes: 14700, state: 'on_yard', reconstructed: false };
const EXIT = {
  container: CONTAINER,
  movement: {
    id: 12,
    seq: 2,
    kind: 'exit',
    movement_type: 'OUT',
    movement_datetime: '2026-10-12T08:30:00.000Z',
    source: 'app',
    created_at: '2026-10-12T08:31:00.000Z',
    user_full_name: 'Alice Admin',
    cancelled_at: null,
    cancelled_by_full_name: null,
    cancel_reason: null,
  },
  vehicle: { id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI' },
  driver: { id: 12, name: 'Jean Mbarga', phone: '+237699001122', permit_number: 'CM-PL-001' },
  mission: { id: 4, started_at: '2026-10-12T08:30:00Z', ended_at: '2026-10-15T08:00:00Z', ended_by_full_name: 'Bruno Sup', cancelled_at: null, state: 'ended' },
  exit_document: {
    id: 9,
    document_number: 'BS-2026-000012',
    destination_type: 'client',
    destination_name: 'CAMRAIL Bonabéri',
    destination_address: 'Zone industrielle',
    reason: 'export',
    reason_note: null,
    vessel_name: 'MSC Anna',
    voyage_number: '045E',
    seal_number: 'CM123456',
    notes: 'RAS',
    processed: false,
    issued_by_name: 'Alice Admin',
    cancelled_at: null,
  },
  previous: { id: 1, movement_type: 'IN', movement_datetime: '2026-10-10T07:00:00Z' },
  next: { id: 15, movement_type: 'IN', movement_datetime: '2026-10-15T08:00:00Z' },
  span: { kind: 'outside', from: '2026-10-12T08:30:00Z', to: '2026-10-15T08:00:00Z', minutes: 4290, outcome: 'returned' },
  dwell: DWELL,
};
const ARRIVAL = {
  ...EXIT,
  movement: { ...EXIT.movement, id: 1, seq: 1, kind: 'arrival', movement_type: 'IN', movement_datetime: '2026-10-10T07:00:00Z', source: 'migration', user_full_name: null },
  vehicle: null,
  driver: null,
  mission: null,
  exit_document: null,
  previous: null,
  next: { id: 12, movement_type: 'OUT', movement_datetime: '2026-10-12T08:30:00Z' },
  span: { kind: 'yard', from: '2026-10-10T07:00:00Z', to: '2026-10-12T08:30:00Z', minutes: 2970, outcome: 'left' },
};

const query = (data, extra = {}) => ({ data, isLoading: false, isError: false, isFetching: false, isPlaceholderData: false, error: null, refetch: h.refetch, ...extra });

function renderDialog(props = {}) {
  const onNavigate = vi.fn();
  const onClose = vi.fn();
  render(
    <MemoryRouter>
      <MovementReportDialog open containerId={501} containerNumber="MSCU1234567" movementId={12} canShare onNavigate={onNavigate} onClose={onClose} {...props} />
    </MemoryRouter>
  );
  return { onNavigate, onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.useMovementReport.mockReturnValue(query(EXIT));
});

describe('MovementReportDialog — sortie', () => {
  it('is titled by the kind of movement, with its date, container and rank', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Sortie du parc' });
    expect(dialog).toHaveAccessibleDescription('12/10/2026 09:30 · conteneur MSCU1234567 · mouvement n° 2');
    expect(h.useMovementReport).toHaveBeenCalledWith(501, 12);
  });

  it('shows the time outside until the return, and the dwell time of the container', () => {
    renderDialog();
    const outside = screen.getByRole('group', { name: 'Hors du parc' });
    expect(outside).toHaveTextContent('2 j 23 h');
    expect(outside).toHaveTextContent('Jusqu’à l’entrée du 15/10/2026 09:00');
    const dwell = screen.getByRole('group', { name: 'Temps de séjour' });
    expect(dwell).toHaveTextContent('10 j 5 h');
    expect(dwell).toHaveTextContent('En cours : sur le parc depuis le 10/10/2026 08:00');
  });

  it('tells who recorded it, when, from where', () => {
    renderDialog();
    const record = within(screen.getByRole('region', { name: 'Enregistrement' }));
    expect(record.getByText('Alice Admin')).toBeInTheDocument();
    expect(record.getByText('12/10/2026 09:31')).toBeInTheDocument();
    expect(record.getByText('Saisi dans l’application')).toBeInTheDocument();
  });

  it('names the vehicle and the driver (links to their pages, phone in full) and the mission', () => {
    renderDialog();
    const transport = within(screen.getByRole('region', { name: 'Transport' }));
    expect(transport.getByRole('link', { name: 'TRSRLT0018' })).toHaveAttribute('href', '/vehicles/7');
    expect(transport.getByText(/Tracteur \+ semi-remorque/)).toHaveTextContent('Tracteur + semi-remorque · Semi-remorque SRCE0122');
    expect(transport.getByRole('link', { name: 'Jean Mbarga' })).toHaveAttribute('href', '/drivers/12');
    expect(transport.getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(transport.getByText('Permis CM-PL-001')).toBeInTheDocument();
    expect(transport.getByText('Terminée le 15/10/2026 09:00 par Bruno Sup')).toBeInTheDocument();
  });

  it('details the exit slip: destination, reason, vessel, seal, remarks, and its PDF actions with sharing', () => {
    renderDialog();
    const slip = within(screen.getByRole('region', { name: 'Bon de sortie' }));
    expect(slip.getByText('BS-2026-000012')).toBeInTheDocument();
    expect(slip.getByText('Valide')).toBeInTheDocument();
    expect(slip.getByText('Client / chargeur · CAMRAIL Bonabéri')).toBeInTheDocument();
    expect(slip.getByText('Zone industrielle')).toBeInTheDocument();
    expect(slip.getByText('Export (embarquement)')).toBeInTheDocument();
    expect(slip.getByText('MSC Anna · voyage n° 045E')).toBeInTheDocument();
    expect(slip.getByText('CM123456')).toBeInTheDocument();
    expect(slip.getByText('RAS')).toBeInTheDocument();
    expect(slip.getByText(/actions-bon BS-2026-000012/)).toBeInTheDocument();
  });

  it('shares the slip with the driver in its own window, then comes back to the report', async () => {
    renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'stub-partager' }));
    expect(screen.queryByRole('dialog', { name: 'Sortie du parc' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'stub-partage' })).toHaveTextContent('partage BS-2026-000012');

    await userEvent.click(screen.getByRole('button', { name: 'stub-fermer-partage' }));
    expect(screen.getByRole('dialog', { name: 'Sortie du parc' })).toBeInTheDocument();
  });

  it('does not offer sharing to whoever cannot process containers', () => {
    renderDialog({ canShare: false });
    expect(screen.queryByRole('button', { name: 'stub-partager' })).not.toBeInTheDocument();
  });

  it('says when an exit has no slip (recorded before slips existed)', () => {
    h.useMovementReport.mockReturnValue(query({ ...EXIT, exit_document: null }));
    renderDialog();
    expect(within(screen.getByRole('region', { name: 'Bon de sortie' }).parentElement).getByText(/elle a été enregistrée avant les bons de sortie/)).toBeInTheDocument();
  });

  it('browses to the previous or the next movement', async () => {
    const { onNavigate } = renderDialog();
    const navigation = within(screen.getByRole('navigation', { name: 'Parcourir l’historique' }));

    await userEvent.click(navigation.getByRole('button', { name: /Mouvement précédent/ }));
    expect(onNavigate).toHaveBeenLastCalledWith(1);
    await userEvent.click(navigation.getByRole('button', { name: /Mouvement suivant/ }));
    expect(onNavigate).toHaveBeenLastCalledWith(15);
  });

  it('closes', async () => {
    const { onClose } = renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('MovementReportDialog — arrivée, annulation, états', () => {
  it('shows the time spent on the yard until the exit, an imported arrival, and no previous movement', () => {
    h.useMovementReport.mockReturnValue(query(ARRIVAL));
    renderDialog({ movementId: 1 });

    const dialog = screen.getByRole('dialog', { name: 'Arrivée sur le parc' });
    expect(within(dialog).getByRole('group', { name: 'Sur le parc' })).toHaveTextContent('2 j 1 h');
    expect(within(dialog).getByRole('group', { name: 'Sur le parc' })).toHaveTextContent('Jusqu’à la sortie du 12/10/2026 09:30');
    expect(dialog).toHaveTextContent('Repris de l’ancien historique');
    expect(dialog).toHaveTextContent('Aucun véhicule enregistré');
    expect(within(dialog).queryByRole('region', { name: 'Bon de sortie' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Mouvement précédent/ })).toBeDisabled();
  });

  it('marks the last exit of a processed container as final', () => {
    h.useMovementReport.mockReturnValue(query({ ...EXIT, next: null, span: { kind: 'outside', from: EXIT.span.from, to: null, minutes: null, outcome: 'final' } }));
    renderDialog();
    const outside = screen.getByRole('group', { name: 'Hors du parc' });
    expect(outside).toHaveTextContent('Sortie définitive');
    expect(outside).toHaveTextContent('Le conteneur est traité : il ne revient pas sur le parc.');
  });

  it('shows a cancelled movement: when, by whom and why, its cancelled slip, and no duration', () => {
    h.useMovementReport.mockReturnValue(
      query({
        ...EXIT,
        movement: { ...EXIT.movement, cancelled_at: '2026-10-12T10:00:00Z', cancelled_by_full_name: 'Bruno Sup', cancel_reason: 'Erreur de saisie' },
        exit_document: { ...EXIT.exit_document, cancelled_at: '2026-10-12T10:00:00Z' },
        mission: { ...EXIT.mission, state: 'cancelled' },
        previous: null,
        next: null,
        span: null,
      })
    );
    renderDialog();

    const cancellation = within(screen.getByRole('region', { name: 'Annulation' }));
    expect(cancellation.getByText('12/10/2026 11:00')).toBeInTheDocument();
    expect(cancellation.getByText('Bruno Sup')).toBeInTheDocument();
    expect(cancellation.getByText('« Erreur de saisie »')).toBeInTheDocument();
    expect(screen.getByText('Mouvement annulé : il ne compte dans aucune durée.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Hors du parc' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Bon de sortie' })).getByText('Annulé')).toBeInTheDocument();
    expect(screen.getByText('Annulée avec la sortie')).toBeInTheDocument();
    // Bon annulé : téléchargeable (il porte « ANNULÉ »), jamais partageable.
    expect(screen.getByText(/actions-bon BS-2026-000012/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'stub-partager' })).not.toBeInTheDocument();
  });

  it('shows a skeleton while loading, then the error with a retry', async () => {
    h.useMovementReport.mockReturnValue(query(undefined, { isLoading: true }));
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Détail du mouvement' })).toHaveTextContent('Chargement du détail…');

    h.useMovementReport.mockReturnValue(query(undefined, { isError: true, error: new Error('Mouvement introuvable.') }));
    renderDialog();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Mouvement introuvable.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('dims the previous report while the next one loads', () => {
    h.useMovementReport.mockReturnValue(query(EXIT, { isPlaceholderData: true, isFetching: true }));
    renderDialog({ movementId: 15 });
    expect(screen.getByTestId('report-body')).toHaveAttribute('aria-busy', 'true');
    // On ne navigue pas depuis un rapport qui n'est plus le bon.
    expect(screen.getByRole('button', { name: /Mouvement suivant/ })).toBeDisabled();
  });

  it('is translated', async () => {
    await i18n.changeLanguage('en');
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Exit from the yard' });
    expect(within(dialog).getByRole('group', { name: 'Outside the yard' })).toHaveTextContent('2 d 23 h');
    expect(within(dialog).getByRole('region', { name: 'Exit slip' })).toHaveTextContent('Client / shipper · CAMRAIL Bonabéri');
    await i18n.changeLanguage('fr');
  });
});
