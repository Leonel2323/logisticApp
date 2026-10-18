import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerDetail from '../ContainerDetail';
import LocationProbe from '../../test/LocationProbe';

const {
  useContainer,
  useDeleteContainer,
  useMarkContainerProcessed,
  useCancelContainerProcessing,
  deleteMutate,
  markMutate,
  cancelMutate,
  cancelReset,
  refetch,
  useAuth,
  showToast,
} = vi.hoisted(() => ({
  useContainer: vi.fn(),
  useDeleteContainer: vi.fn(),
  useMarkContainerProcessed: vi.fn(),
  useCancelContainerProcessing: vi.fn(),
  deleteMutate: vi.fn(),
  markMutate: vi.fn(),
  cancelMutate: vi.fn(),
  cancelReset: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useContainers', () => ({ useContainer, useDeleteContainer, useMarkContainerProcessed, useCancelContainerProcessing }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
// Fenêtre « Marquer traité » : recherche de véhicules et chauffeurs simulée (aucun appel réseau).
vi.mock('../../hooks/useVehicles', () => ({
  useVehicleSearch: () => ({ vehicles: [], total: 0, isLoading: false, isError: false, searching: false, onSearch: () => {}, refetch: () => {} }),
}));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({
  ...(await importOriginal()),
  useDrivers: () => ({ data: [], isLoading: false, isError: false, refetch: () => {} }),
}));

const ADMIN = [
  'containers:read', 'containers:create', 'containers:update', 'containers:update_any',
  'containers:delete', 'containers:process', 'containers:unprocess', 'bookings:read', 'clients:read',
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
      movement_type: 'IN',
      movement_datetime: '2026-10-15T09:00:00.000Z',
      user_full_name: 'Awa Opératrice',
      vehicle_plate: 'LT123AB',
      driver_name: 'Paul Ngono',
      cancelled_at: null,
    },
    {
      id: 7,
      movement_type: 'IN',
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
  useMarkContainerProcessed.mockReturnValue({ mutate: markMutate, isPending: false });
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

  it('says when the container is still waiting to be processed', () => {
    renderPage();

    expect(within(screen.getByRole('complementary', { name: 'Informations' })).getByText('En attente de traitement')).toBeInTheDocument();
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
  it('explains an empty history', () => {
    renderPage();
    const history = screen.getByRole('region', { name: 'Historique des mouvements' });

    expect(within(history).getByText('Aucun mouvement pour l’instant')).toBeInTheDocument();
    expect(within(history).getByText('0 mouvement')).toBeInTheDocument();
  });

  it('lists the movements, most recent first, with who, when, vehicle and driver', () => {
    mockContainer(PROCESSED);
    renderPage();
    const items = within(screen.getByRole('list', { name: 'Mouvements' })).getAllByRole('listitem');

    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Entrée');
    expect(items[0]).toHaveTextContent('15/10/2026 10:00');
    expect(items[0]).toHaveTextContent('Awa Opératrice');
    expect(items[0]).toHaveTextContent('LT123AB');
    expect(items[0]).toHaveTextContent('Paul Ngono');
    expect(within(items[0]).getByText('15/10/2026 10:00').closest('time')).toHaveAttribute('datetime', '2026-10-15T09:00:00.000Z');
  });

  it('keeps a cancelled movement, marked in words (not only by colour), with who, when and why', () => {
    mockContainer(PROCESSED);
    renderPage();
    const cancelled = within(screen.getByRole('list', { name: 'Mouvements' })).getAllByRole('listitem')[1];

    expect(within(cancelled).getByText('Annulé')).toBeInTheDocument();
    expect(cancelled).toHaveTextContent('Marc Superviseur');
    expect(cancelled).toHaveTextContent('14/10/2026 12:00');
    expect(cancelled).toHaveTextContent('Mauvais conteneur scanné');
  });
});

describe('ContainerDetail — actions selon le rôle', () => {
  it('admin: mark processed is the main action, edit and delete are offered', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Marquer traité' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', '/containers/501/edit');
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
  });

  it('marks the container as processed from its dialog, with what the stats need', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Marquer traité' }));
    const dialog = screen.getByRole('dialog', { name: /Marquer traité/ });
    await user.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

    expect(markMutate).toHaveBeenCalledWith({ id: 501, data: {}, bookingId: 103, type: '40HC', inlineError: true }, expect.any(Object));
  });

  it('shows the processing in progress and blocks a second click', async () => {
    const user = userEvent.setup();
    useMarkContainerProcessed.mockReturnValue({ mutate: markMutate, isPending: true });
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Marquer traité' }));

    expect(within(screen.getByRole('dialog', { name: /Marquer traité/ })).getByRole('button', { name: 'Traitement…' })).toBeDisabled();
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
    expect(button).toHaveAccessibleDescription('Suppression impossible : ce conteneur a 2 mouvements dans son historique.');
  });

  it('an operator processes, edits his own unprocessed container, never deletes nor unprocesses', () => {
    asUser(OPERATOR, 2);
    renderPage();

    expect(screen.getByRole('button', { name: 'Marquer traité' })).toBeInTheDocument();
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

    expect(screen.queryByRole('button', { name: 'Marquer traité' })).not.toBeInTheDocument();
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
