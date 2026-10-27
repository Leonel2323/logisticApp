import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerDetail from '../ContainerDetail';
import LocationProbe from '../../test/LocationProbe';

const {
  useContainer,
  useDeleteContainer,
  useCancelContainerProcessing,
  useCancelContainerExit,
  useMarkContainerTreated,
  useReturnContainer,
  deleteMutate,
  treatMutate,
  returnMutate,
  cancelExitMutate,
  cancelMutate,
  cancelReset,
  refetch,
  useAuth,
  showToast,
} = vi.hoisted(() => ({
  useContainer: vi.fn(),
  useDeleteContainer: vi.fn(),
  useCancelContainerProcessing: vi.fn(),
  useCancelContainerExit: vi.fn(),
  useMarkContainerTreated: vi.fn(),
  useReturnContainer: vi.fn(),
  deleteMutate: vi.fn(),
  treatMutate: vi.fn(),
  returnMutate: vi.fn(),
  cancelExitMutate: vi.fn(),
  cancelMutate: vi.fn(),
  cancelReset: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useContainers', () => ({
  useContainer,
  useDeleteContainer,
  useCancelContainerProcessing,
  useCancelContainerExit,
  useMarkContainerTreated,
  useReturnContainer,
}));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
// La fenêtre de sortie et la carte des bons ont leurs propres tests.
vi.mock('../../components/exits/ExitContainerDialog', () => ({
  default: ({ open, container, bookingId, canShare, canAssign }) =>
    open ? (
      <div role="dialog" aria-label="stub-sortie">
        sortie de {container.container_number} · booking {String(bookingId)} · partage {String(canShare)} · affectation {String(canAssign)}
      </div>
    ) : null,
}));
vi.mock('../../components/exits/ExitDocumentsCard', () => ({
  default: ({ containerId, canShare }) => <section aria-label="stub-bons">bons de {containerId} · partage {String(canShare)}</section>,
}));
// L'historique (liste, « Voir », PDF) a ses propres tests.
vi.mock('../../components/history/MovementHistory', () => ({
  default: ({ container, canShare }) => (
    <section aria-label="stub-historique">
      historique de {container.container_number} · {container.movements.length} mouvements · partage {String(canShare)}
    </section>
  ),
}));

const ADMIN = [
  'containers:read', 'containers:create', 'containers:update', 'containers:update_any',
  'containers:delete', 'containers:process', 'containers:unprocess', 'bookings:read', 'clients:read', 'vehicles:assign',
];
const OPERATOR = ['containers:read', 'containers:create', 'containers:update', 'containers:process'];
const VIEWER = ['containers:read'];
function asUser(permissions = ADMIN, id = 1) {
  useAuth.mockReturnValue({ user: { id }, can: (permission) => permissions.includes(permission) });
}

const BOOKING = {
  id: 103,
  booking_number: 'ZU1400003',
  shipping_company: 'YANG MING',
  status: 'en_cours',
  start_date: '2026-10-01',
  end_date: '2026-10-31',
  client_name: 'WOURI LOGISTICS',
  deleted_at: null,
};

const PENDING = {
  id: 501,
  container_number: 'MSCU1234567',
  type: '40HC',
  state: 'PLEIN',
  category: 'reefer',
  merchandise: 'Bananes plantain',
  booking_id: 103,
  client_id: 62,
  is_processed: false,
  arrival_datetime: '2026-10-14T07:30:00.000Z',
  departure_datetime: null,
  created_at: '2026-10-14T07:30:00.000Z',
  created_by: 2,
  booking: BOOKING,
  client: { id: 62, name: 'WOURI LOGISTICS', code: 'CLI0062' },
  movements: [],
};

const PROCESSED = {
  ...PENDING,
  is_processed: true,
  departure_datetime: '2026-10-15T09:00:00.000Z',
  movements: [
    {
      id: 12,
      seq: 2,
      movement_type: 'OUT',
      movement_datetime: '2026-10-15T09:00:00.000Z',
      user_full_name: 'Awa Opératrice',
      vehicle_plate: 'LT123AB',
      driver_name: 'Paul Ngono',
      cancelled_at: null,
    },
    {
      id: 7,
      seq: 2,
      movement_type: 'OUT',
      movement_datetime: '2026-10-14T10:00:00.000Z',
      user_full_name: 'Awa Opératrice',
      vehicle_plate: null,
      driver_name: null,
      cancelled_at: '2026-10-14T11:00:00.000Z',
      cancelled_by_full_name: 'Marc Superviseur',
      cancel_reason: 'Mauvais conteneur scanné',
    },
  ],
};

function mockContainer(container = PENDING, state = {}) {
  useContainer.mockReturnValue({ data: container, isLoading: false, isError: false, error: null, refetch, ...state });
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
    </>
  );
}

function renderPage(path = '/containers/501', state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/containers/:id" element={<ContainerDetail />} />
        <Route path="/containers" element={<LocationDisplay />} />
        <Route path="/containers/:id/edit" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockContainer();
  useDeleteContainer.mockReturnValue({ mutate: deleteMutate, isPending: false });
  useMarkContainerTreated.mockReturnValue({ mutate: treatMutate, isPending: false });
  useReturnContainer.mockReturnValue({ mutate: returnMutate, isPending: false });
  useCancelContainerExit.mockReturnValue({ mutate: cancelExitMutate, reset: cancelReset, isPending: false, error: null });
  useCancelContainerProcessing.mockReturnValue({ mutate: cancelMutate, reset: cancelReset, isPending: false, error: null });
});

describe('ContainerDetail — en-tête', () => {
  it('shows the breadcrumb, the number and every badge', () => {
    renderPage();

    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(breadcrumb).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute('href', '/containers');
    expect(screen.getByRole('heading', { level: 1, name: 'MSCU1234567' })).toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(within(header).getByText('40HC')).toBeInTheDocument();
    expect(within(header).getByText('Plein')).toBeInTheDocument();
    expect(within(header).getByText('Frigorifique (reefer)')).toBeInTheDocument();
    expect(within(header).getByText('En attente')).toBeInTheDocument();
  });

  it('offers to copy the container number', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Copier le numéro MSCU1234567' })).toBeInTheDocument();
  });

  it('goes back to the list the user came from, filters included', () => {
    renderPage('/containers/501', { from: '/containers?type=40HC' });

    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/containers?type=40HC');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute(
      'href',
      '/containers?type=40HC'
    );
  });

  it('never follows an external « from » address', () => {
    renderPage('/containers/501', { from: '//evil.example' });

    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/containers');
  });
});

describe('ContainerDetail — informations et rattachement', () => {
  it('shows the merchandise, the arrival and the processing in Douala time', () => {
    mockContainer(PROCESSED);
    renderPage();
    const info = screen.getByRole('complementary', { name: 'Informations' });

    expect(within(info).getByText('Bananes plantain')).toBeInTheDocument();
    expect(within(info).getByText('14/10/2026 08:30')).toBeInTheDocument();
    expect(within(info).getByText('15/10/2026 10:00')).toBeInTheDocument();
  });

  it('says when the container is still waiting on the yard', () => {
    renderPage();

    expect(within(screen.getByRole('complementary', { name: 'Informations' })).getByText('Sur le parc, en attente de traitement')).toBeInTheDocument();
    expect(within(screen.getByRole('complementary', { name: 'Informations' })).getByText('Arrivée sur le parc')).toBeInTheDocument();
  });

  describe('a container that left without being treated (« en cours »)', () => {
    const IN_PROGRESS = { ...PENDING, status: 'en_cours', is_processed: false, last_movement_type: 'OUT', departure_datetime: '2026-10-15T09:00:00.000Z' };

    it('shows the « En cours » status and when it left', () => {
      mockContainer(IN_PROGRESS);
      renderPage();

      expect(screen.getAllByText('En cours').length).toBeGreaterThan(0);
      const info = within(screen.getByRole('complementary', { name: 'Informations' }));
      expect(info.getByText(/sorti le/)).toBeInTheDocument();
      expect(info.getByText('15/10/2026 10:00').closest('time')).toHaveAttribute('datetime', '2026-10-15T09:00:00.000Z');
      expect(info.queryByText('Sur le parc, en attente de traitement')).not.toBeInTheDocument();
    });

    it('offers the next steps of a container that is out: mark processed, record the return, cancel the exit', () => {
      mockContainer(IN_PROGRESS);
      renderPage();

      expect(screen.getByRole('button', { name: 'Marquer traité' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Valider l’entrée' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Annuler la sortie' })).toBeEnabled();
      // Il est sorti : pas de seconde sortie avant son retour, et rien à « annuler le traitement ».
      expect(screen.queryByRole('button', { name: 'Enregistrer la sortie' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Nouvelle sortie' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Annuler le traitement' })).not.toBeInTheDocument();
    });

    it('lets an operator process or bring it back, but not cancel the exit (managers only)', () => {
      asUser(OPERATOR, 2);
      mockContainer(IN_PROGRESS);
      renderPage();

      expect(screen.getByRole('button', { name: 'Marquer traité' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Valider l’entrée' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Annuler la sortie' })).not.toBeInTheDocument();
    });

    it('a container that came back (last movement IN) can leave again', () => {
      mockContainer({ ...IN_PROGRESS, last_movement_type: 'IN' });
      renderPage();

      expect(screen.getByRole('button', { name: 'Nouvelle sortie' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Marquer traité' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Valider l’entrée' })).not.toBeInTheDocument();
    });

    it('marks the container processed after a confirmation, with what the stats need', async () => {
      const user = userEvent.setup();
      mockContainer(IN_PROGRESS);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Marquer traité' }));
      const dialog = screen.getByRole('dialog', { name: 'Marquer MSCU1234567 comme traité ?' });
      expect(treatMutate).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

      expect(treatMutate).toHaveBeenCalledWith({ id: 501, bookingId: 103, type: '40HC' }, expect.any(Object));
    });

    it('closes the confirmation on success and shows the refusal of the server otherwise', async () => {
      const user = userEvent.setup();
      mockContainer(IN_PROGRESS);
      treatMutate.mockImplementationOnce((_vars, { onError }) => onError(new Error('Ce conteneur est déjà marqué comme traité.')));
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Marquer traité' }));
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Marquer traité' }));
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Ce conteneur est déjà marqué comme traité.');

      treatMutate.mockImplementationOnce((_vars, { onSuccess }) => onSuccess());
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Marquer traité' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('records the return after a confirmation', async () => {
      const user = userEvent.setup();
      mockContainer(IN_PROGRESS);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Valider l’entrée' }));
      const dialog = screen.getByRole('dialog', { name: 'Valider l’entrée de MSCU1234567 sur le parc ?' });
      await user.click(within(dialog).getByRole('button', { name: 'Valider l’entrée' }));

      expect(returnMutate).toHaveBeenCalledWith({ id: 501, data: {} }, expect.any(Object));
    });

    it('cancels the exit with a reason, and says its slip is cancelled with it', async () => {
      const user = userEvent.setup();
      mockContainer(IN_PROGRESS);
      renderPage();

      await user.click(screen.getByRole('button', { name: 'Annuler la sortie' }));
      const dialog = screen.getByRole('dialog', { name: 'Annuler la sortie ?' });
      expect(dialog).toHaveTextContent('son bon de sortie est annulé');
      await user.type(within(dialog).getByLabelText(/motif/i), 'Sortie saisie par erreur');
      await user.click(within(dialog).getByRole('button', { name: 'Annuler la sortie' }));

      expect(cancelExitMutate).toHaveBeenCalledWith({ id: 501, reason: 'Sortie saisie par erreur' }, expect.any(Object));
    });

    it('says before why the exit cannot be cancelled once the booking is deleted', () => {
      mockContainer({ ...IN_PROGRESS, booking: { ...BOOKING, deleted_at: '2026-10-20T10:00:00Z' } });
      renderPage();

      expect(screen.getByRole('button', { name: 'Annuler la sortie' })).toBeDisabled();
    });
  });

  it('links to the booking (with its status) and to the client', () => {
    renderPage();
    const links = screen.getByRole('region', { name: 'Rattachement' });

    expect(within(links).getByRole('link', { name: 'ZU1400003' })).toHaveAttribute('href', '/bookings/103');
    expect(within(links).getByText('YANG MING')).toBeInTheDocument();
    expect(within(links).getByText('En cours')).toBeInTheDocument();
    expect(within(links).getByRole('link', { name: 'WOURI LOGISTICS' })).toHaveAttribute('href', '/clients/62');
  });

  it('names a deleted booking without linking to it', () => {
    mockContainer({ ...PENDING, booking: { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING', deleted_at: '2026-10-01T10:00:00Z' } });
    renderPage();
    const links = screen.getByRole('region', { name: 'Rattachement' });

    expect(within(links).queryByRole('link', { name: 'ZU1400003' })).not.toBeInTheDocument();
    expect(within(links).getByText('Ce booking a été supprimé.')).toBeInTheDocument();
  });

  it('says when no sender is attached, and when no consignee is given', () => {
    mockContainer({ ...PENDING, client_id: null, client: null });
    renderPage();

    const attachment = within(screen.getByRole('region', { name: 'Rattachement' }));
    expect(attachment.getByText('Aucun expéditeur rattaché')).toBeInTheDocument();
    expect(attachment.getByText('Aucun destinataire renseigné')).toBeInTheDocument();
  });

  it('shows the sender and the consignee apart, each linked to its client page', () => {
    mockContainer({ ...PENDING, consignee_client_id: 70, consignee: { id: 70, name: 'CIMENCAM', code: 'CLI0070' } });
    renderPage();

    const attachment = within(screen.getByRole('region', { name: 'Rattachement' }));
    expect(attachment.getByText('Expéditeur')).toBeInTheDocument();
    expect(attachment.getByText('Destinataire')).toBeInTheDocument();
    expect(attachment.getByRole('link', { name: 'WOURI LOGISTICS' })).toHaveAttribute('href', '/clients/62');
    expect(attachment.getByRole('link', { name: 'CIMENCAM' })).toHaveAttribute('href', '/clients/70');
    expect(attachment.getByText('CLI0070')).toBeInTheDocument();
  });
});

describe('ContainerDetail — historique des mouvements', () => {
  it('shows the history of the container, sharing for who may process', () => {
    mockContainer(PROCESSED);
    renderPage();
    expect(screen.getByRole('region', { name: 'stub-historique' })).toHaveTextContent('historique de MSCU1234567 · 2 mouvements · partage true');
  });

  it('a viewer reads the history without sharing', () => {
    asUser(VIEWER);
    renderPage();
    expect(screen.getByRole('region', { name: 'stub-historique' })).toHaveTextContent('partage false');
  });
});

describe('ContainerDetail — temps de séjour', () => {
  const info = () => within(screen.getByRole('complementary', { name: 'Informations' }));

  it('runs while the container is on the yard', () => {
    mockContainer({ ...PENDING, dwell: { started_at: '2026-10-14T07:30:00.000Z', ended_at: null, minutes: 8790, state: 'on_yard', reconstructed: false } });
    renderPage();
    expect(info().getByText('Temps de séjour')).toBeInTheDocument();
    expect(info().getByText('6 j 2 h')).toBeInTheDocument();
    expect(info().getByText('En cours : sur le parc depuis le 14/10/2026 08:30')).toBeInTheDocument();
    expect(info().getByText('Du premier IN au dernier OUT')).toBeInTheDocument();
  });

  it('is final once processed, and says when the dates were taken over', () => {
    mockContainer({
      ...PROCESSED,
      dwell: { started_at: '2026-10-14T07:30:00.000Z', ended_at: '2026-10-15T09:00:00.000Z', minutes: 1530, state: 'final', reconstructed: true },
    });
    renderPage();
    expect(info().getByText('1 j 1 h')).toBeInTheDocument();
    expect(info().getByText('Définitif : du 14/10/2026 08:30 au 15/10/2026 10:00')).toBeInTheDocument();
    expect(info().getByText(/durée indicative/)).toBeInTheDocument();
  });

  it('is provisional while the container is out without being processed', () => {
    mockContainer({
      ...PENDING,
      status: 'en_cours',
      last_movement_type: 'OUT',
      dwell: { started_at: '2026-10-14T07:30:00.000Z', ended_at: '2026-10-15T09:00:00.000Z', minutes: 1530, state: 'provisional', reconstructed: false },
    });
    renderPage();
    expect(info().getByText('Provisoire : sorti le 15/10/2026 10:00 sans être traité')).toBeInTheDocument();
  });

  it('says when it cannot be measured', () => {
    mockContainer({ ...PENDING, dwell: null });
    renderPage();
    expect(info().getByText('Non mesurable : aucune arrivée enregistrée.')).toBeInTheDocument();
  });
});

describe('ContainerDetail — actions selon le rôle', () => {
  it('admin: the exit is the main action, edit and delete are offered', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Enregistrer la sortie' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Marquer traité' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', '/containers/501/edit');
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
  });

  it('opens the exit dialog for this container, with its booking for the stats, and sharing for who may process', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Enregistrer la sortie' }));

    expect(screen.getByRole('dialog', { name: 'stub-sortie' })).toHaveTextContent('sortie de MSCU1234567 · booking 103 · partage true · affectation true');
  });

  it('shows the exit slips of the container', () => {
    renderPage();
    expect(screen.getByRole('region', { name: 'stub-bons' })).toHaveTextContent('bons de 501 · partage true');
  });

  it('a processed container can be unprocessed (with a reason), not processed again', async () => {
    const user = userEvent.setup();
    mockContainer(PROCESSED);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Marquer traité' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Annuler le traitement' }));
    const dialog = screen.getByRole('dialog', { name: 'Annuler le traitement ?' });
    await user.type(within(dialog).getByLabelText(/motif/i), 'Erreur de saisie');
    await user.click(within(dialog).getByRole('button', { name: 'Annuler le traitement' }));

    expect(cancelMutate).toHaveBeenCalledWith({ id: 501, reason: 'Erreur de saisie', bookingId: 103, type: '40HC' }, expect.any(Object));
  });

  it('disables deletion and says why when the container has a history', () => {
    mockContainer(PROCESSED);
    renderPage();
    const button = screen.getByRole('button', { name: 'Supprimer' });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("Suppression impossible : l'historique de ce conteneur contient 2 mouvements après son arrivée.");
  });

  it('lets an admin delete a container that never left: its arrival alone is no history to keep', () => {
    mockContainer({ ...PENDING, movements: [{ id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-14T07:30:00.000Z', cancelled_at: null }] });
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
    expect(screen.queryByText(/Suppression impossible/)).not.toBeInTheDocument();
  });

  it('blocks the deletion as soon as an exit exists, even a cancelled one', () => {
    mockContainer({
      ...PENDING,
      movements: [
        { id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-14T07:30:00.000Z', cancelled_at: null },
        { id: 2, seq: 2, movement_type: 'OUT', movement_datetime: '2026-10-15T09:00:00.000Z', cancelled_at: '2026-10-15T10:00:00.000Z' },
      ],
    });
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText("Suppression impossible : l'historique de ce conteneur contient 1 mouvement après son arrivée.")).toBeInTheDocument();
  });

  it('reads the arrival in its movement when the container has no arrival date (older data)', () => {
    mockContainer({
      ...PENDING,
      arrival_datetime: null,
      movements: [{ id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-08T18:40:00.000Z', cancelled_at: null }],
    });
    renderPage();
    const info = within(screen.getByRole('complementary', { name: 'Informations' }));

    expect(info.getByText('08/10/2026 19:40').closest('time')).toHaveAttribute('datetime', '2026-10-08T18:40:00.000Z');
    expect(info.queryByText('Non renseignée', { selector: 'span' })).not.toBeInTheDocument();
  });

  it('an operator processes, edits his own unprocessed container, never deletes nor unprocesses', () => {
    asUser(OPERATOR, 2);
    renderPage();

    expect(screen.getByRole('button', { name: 'Enregistrer la sortie' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('an operator neither edits nor unprocesses a processed container', () => {
    asUser(OPERATOR, 2);
    mockContainer(PROCESSED);
    renderPage();

    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler le traitement' })).not.toBeInTheDocument();
  });

  it('a viewer only reads', () => {
    asUser(VIEWER, 4);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Enregistrer la sortie' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'stub-bons' })).toHaveTextContent('partage false');
    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('opens the edit form with this page as return page and the list origin kept', async () => {
    const user = userEvent.setup();
    renderPage('/containers/501', { from: '/containers?type=40HC' });

    await user.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(location()).toBe('/containers/501/edit');
    const state = JSON.parse(screen.getByTestId('state').textContent);
    expect(state.from).toBe('/containers?type=40HC');
    expect(state.returnTo.to).toBe('/containers/501');
  });
});

describe('ContainerDetail — suppression', () => {
  it('confirms, deletes, then goes back to the list with a toast', async () => {
    const user = userEvent.setup();
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage('/containers/501', { from: '/containers?type=40HC' });

    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce conteneur ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(501, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Conteneur « MSCU1234567 » supprimé.');
    expect(location()).toBe('/containers?type=40HC');
  });

  it('keeps the dialog open with the server reason when deletion is refused', async () => {
    const user = userEvent.setup();
    deleteMutate.mockImplementation((id, { onError }) => onError(new Error('Impossible de supprimer un conteneur lié à une vente.')));
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByText('Impossible de supprimer un conteneur lié à une vente.')).toBeInTheDocument();
  });
});

describe('ContainerDetail — constats de la relecture', () => {
  it('says before why a processing cannot be cancelled once its booking is deleted', () => {
    mockContainer({ ...PROCESSED, booking: { id: 103, booking_number: 'ZU1400003', deleted_at: '2026-10-20T10:00:00Z' } });
    renderPage();
    const button = screen.getByRole('button', { name: 'Annuler le traitement' });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Annulation impossible : le booking de ce conteneur a été supprimé.');
  });

  it('shows the booking client when the container has no client of its own', () => {
    mockContainer({ ...PENDING, client_id: null, client: null, booking: { ...BOOKING, client_id: 62 } });
    renderPage();
    const links = screen.getByRole('region', { name: 'Rattachement' });

    expect(within(links).getByRole('link', { name: 'WOURI LOGISTICS' })).toHaveAttribute('href', '/clients/62');
    expect(within(links).getByText('Client du booking')).toBeInTheDocument();
  });

  it('opened from a booking: goes back to that booking (with its state), « Conteneurs » stays the list', () => {
    renderPage('/containers/501', { from: '/bookings/103?page=2', fromState: { from: '/bookings?status=retard' } });

    expect(screen.getByRole('link', { name: 'Retour au booking' })).toHaveAttribute('href', '/bookings/103?page=2');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute(
      'href',
      '/containers'
    );
  });

  it('allows deleting a processed container that has no movement (the server only checks the history)', () => {
    mockContainer({ ...PENDING, is_processed: true, movements: [] });
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
  });

  it('lets a very long container number wrap in the breadcrumb (no horizontal scroll at 320 px)', () => {
    renderPage();

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByText('MSCU1234567')).toHaveClass('break-all');
  });
});

describe('ContainerDetail — chargement et erreurs', () => {
  it('shows « introuvable » for an invalid id without calling the API', () => {
    renderPage('/containers/abc');

    expect(screen.getByRole('heading', { name: 'Conteneur introuvable' })).toBeInTheDocument();
    expect(useContainer).toHaveBeenCalledWith(null);
  });

  it('shows « introuvable » when the API answers 404', () => {
    mockContainer(undefined, { isError: true, error: Object.assign(new Error('Conteneur introuvable.'), { status: 404 }) });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Conteneur introuvable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toBeInTheDocument();
  });

  it('shows another error with a retry button', async () => {
    const user = userEvent.setup();
    mockContainer(undefined, { isError: true, error: new Error('Serveur injoignable.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Serveur injoignable.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('shows a skeleton while loading', () => {
    mockContainer(undefined, { isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement du conteneur' })).toBeInTheDocument();
  });
});

describe('ContainerDetail — retour vers la page d’origine', () => {
  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/containers/501', state }]}>
        <Routes>
          <Route path="/containers/:id" element={<ContainerDetail />} />
          <Route path="/bookings/:id" element={<LocationProbe />} />
          <Route path="/clients/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from a client: « Retour au client »', () => {
    renderFrom({ from: '/clients/62' });

    expect(screen.getByRole('link', { name: 'Retour au client' })).toHaveAttribute('href', '/clients/62');
  });

  it('the booking link brings back to this container, its origin kept', async () => {
    renderFrom({ from: '/containers?type=40HC' });

    await userEvent.click(within(screen.getByRole('region', { name: 'Rattachement' })).getByRole('link', { name: 'ZU1400003' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/103');
    expect(screen.getByTestId('from')).toHaveTextContent('/containers/501');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/containers?type=40HC' });
  });

  it('the client link too', async () => {
    renderFrom(undefined);

    await userEvent.click(within(screen.getByRole('region', { name: 'Rattachement' })).getByRole('link', { name: 'WOURI LOGISTICS' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/62');
    expect(screen.getByTestId('from')).toHaveTextContent('/containers/501');
  });
});
