import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerEdit from '../ContainerEdit';

const { useBookings, useBooking, useClients, useClient, useContainer, useUpdateContainer, updateMutateAsync, refetch, useAuth, showToast } =
  vi.hoisted(() => ({
    useBookings: vi.fn(),
    useBooking: vi.fn(),
    useClients: vi.fn(),
    useClient: vi.fn(),
    useContainer: vi.fn(),
    useUpdateContainer: vi.fn(),
    updateMutateAsync: vi.fn(),
    refetch: vi.fn(),
    useAuth: vi.fn(),
    showToast: vi.fn(),
  }));

vi.mock('../../hooks/useBookings', () => ({ useBookings, useBooking }));
vi.mock('../../hooks/useClients', () => ({ useClients, useClient }));
vi.mock('../../hooks/useContainers', () => ({ useContainer, useUpdateContainer }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const MANAGER = ['containers:read', 'containers:update', 'containers:update_any'];
const OPERATOR = ['containers:read', 'containers:update'];
function asUser(permissions = MANAGER, id = 1) {
  useAuth.mockReturnValue({ user: { id }, can: (permission) => permissions.includes(permission) });
}

const BOOKING = { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING', client_name: 'WOURI LOGISTICS' };
const CONTAINER = {
  id: 501,
  container_number: 'MSCU1234567',
  type: '40HC',
  state: 'PLEIN',
  category: 'reefer',
  merchandise: 'Bananes plantain',
  booking_id: 103,
  client_id: null,
  is_processed: false,
  arrival_datetime: '2026-10-14T07:30:00.000Z',
  created_by: 2,
  booking: BOOKING,
  client: null,
  movements: [],
};

function mockContainer(container = CONTAINER, state = {}) {
  useContainer.mockReturnValue({ data: container, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch, ...state });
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

function renderPage(path = '/containers/501/edit', state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/containers/:id/edit" element={<ContainerEdit />} />
        <Route path="/containers/:id" element={<LocationDisplay />} />
        <Route path="/containers" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const save = () => screen.getByRole('button', { name: 'Enregistrer les modifications' });
const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockContainer();
  useBookings.mockReturnValue({ data: { bookings: [BOOKING] }, isFetching: false });
  useBooking.mockReturnValue({ data: BOOKING });
  useClients.mockReturnValue({ data: { clients: [] }, isFetching: false });
  useClient.mockReturnValue({ data: undefined });
  useUpdateContainer.mockReturnValue({ mutateAsync: updateMutateAsync, isPending: false });
  updateMutateAsync.mockResolvedValue({ id: 501, container_number: 'MSCU1234567' });
});

describe('ContainerEdit', () => {
  it('prefills the form, the arrival shown as a fixed movement in Douala time', async () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Modifier MSCU1234567' })).toBeInTheDocument();
    expect(screen.getByLabelText(/numéro de conteneur/i)).toHaveValue('MSCU1234567');
    expect(screen.getByLabelText(/^type/i)).toHaveValue('40HC');
    expect(screen.getByLabelText(/^catégorie/i)).toHaveValue('reefer');
    const arrival = screen.getByRole('group', { name: 'Date d’arrivée' });
    expect(within(arrival).getByText('14/10/2026 08:30').closest('time')).toHaveAttribute('datetime', '2026-10-14T07:30:00.000Z');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Booking' })).toHaveValue('ZU1400003 — YANG MING — WOURI LOGISTICS'));
  });

  it('shows the breadcrumb back to the list of origin and to the detail', () => {
    renderPage('/containers/501/edit', { from: '/containers?type=40HC' });
    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });

    expect(within(breadcrumb).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute('href', '/containers?type=40HC');
    expect(within(breadcrumb).getByRole('link', { name: 'MSCU1234567' })).toHaveAttribute('href', '/containers/501');
  });

  it('sends only the changed fields (partial PUT), then opens the detail with a toast', async () => {
    const user = userEvent.setup();
    renderPage('/containers/501/edit', { from: '/containers?type=40HC' });

    await user.selectOptions(screen.getByLabelText(/^état/i), 'VIDE');
    await user.clear(screen.getByLabelText('Marchandise'));
    await user.click(save());

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledWith({ id: 501, data: { state: 'VIDE', merchandise: null } }));
    expect(showToast).toHaveBeenCalledWith('Conteneur « MSCU1234567 » modifié.');
    expect(location()).toBe('/containers/501');
    expect(JSON.parse(screen.getByTestId('state').textContent).from).toBe('/containers?type=40HC');
  });

  it('does not let the arrival be edited: it is a movement of the history, and the server refuses it', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByLabelText(/date d'arrivée/i)).not.toBeInTheDocument();
    expect(screen.getByText('Enregistrée avec le conteneur (mouvement IN) : elle ne se modifie plus.')).toBeInTheDocument();

    // Une modification d'un autre champ n'envoie jamais l'arrivée.
    await user.clear(screen.getByLabelText('Marchandise'));
    await user.click(save());
    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledWith({ id: 501, data: { merchandise: null } }));
  });

  it('shows the arrival of its movement when the container has no arrival date', () => {
    mockContainer({ ...CONTAINER, arrival_datetime: null, movements: [{ id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-08T18:40:00.000Z', cancelled_at: null }] });
    renderPage();

    expect(within(screen.getByRole('group', { name: 'Date d’arrivée' })).getByText('08/10/2026 19:40')).toBeInTheDocument();
  });

  it('says so when the arrival is not known (older data)', () => {
    mockContainer({ ...CONTAINER, arrival_datetime: null });
    renderPage();

    expect(within(screen.getByRole('group', { name: 'Date d’arrivée' })).getByText('Non renseignée')).toBeInTheDocument();
  });

  it('does not call the API when nothing changed', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(save());

    await waitFor(() => expect(location()).toBe('/containers/501'));
    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('names a deleted booking instead of showing an empty field', () => {
    useBooking.mockReturnValue({ data: undefined, isError: true, error: Object.assign(new Error('introuvable'), { status: 404 }) });
    mockContainer({ ...CONTAINER, booking: { id: 103, booking_number: 'ZU1400003', deleted_at: '2026-10-20T10:00:00Z' } });
    renderPage();

    expect(screen.getByRole('combobox', { name: 'Booking' })).toHaveValue('ZU1400003 (supprimé)');
  });

  it('waits for fresh data before prefilling (a cached version could be stale)', () => {
    mockContainer(CONTAINER, { isFetchedAfterMount: false });
    renderPage();

    expect(screen.queryByRole('button', { name: 'Enregistrer les modifications' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Chargement du conteneur');
  });

  it('shows « introuvable » for an invalid id without calling the API, or on a 404', () => {
    const { unmount } = renderPage('/containers/abc/edit');
    expect(screen.getByRole('heading', { name: 'Conteneur introuvable' })).toBeInTheDocument();
    expect(useContainer).toHaveBeenCalledWith(null);
    unmount();

    mockContainer(undefined, { isError: true, error: Object.assign(new Error('Conteneur introuvable.'), { status: 404 }) });
    renderPage();
    expect(screen.getByRole('heading', { name: 'Conteneur introuvable' })).toBeInTheDocument();
  });

  it('explains to an operator why a processed container cannot be edited, without a form', () => {
    asUser(OPERATOR, 2);
    mockContainer({ ...CONTAINER, is_processed: true });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Modification impossible' })).toBeInTheDocument();
    expect(screen.getByText(/déjà traité/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la fiche' })).toHaveAttribute('href', '/containers/501');
    expect(screen.queryByRole('button', { name: 'Enregistrer les modifications' })).not.toBeInTheDocument();
  });

  it('explains to an operator that he only edits the containers he created', () => {
    asUser(OPERATOR, 3);
    renderPage();

    expect(screen.getByRole('heading', { name: 'Modification impossible' })).toBeInTheDocument();
    expect(screen.getByText(/que vous avez créés/)).toBeInTheDocument();
  });

  it('lets an operator edit his own unprocessed container', () => {
    asUser(OPERATOR, 2);
    renderPage();

    expect(save()).toBeInTheDocument();
  });
});

describe('ContainerEdit — destinataire', () => {
  it('prefills the consignee and removes it with a partial PUT (null)', async () => {
    mockContainer({ ...CONTAINER, consignee_client_id: 70, consignee: { id: 70, name: 'CIMENCAM' } });
    useClient.mockImplementation((id) => ({ data: id === '70' ? { id: 70, name: 'CIMENCAM' } : undefined }));
    const user = userEvent.setup();
    renderPage();

    const consignee = screen.getByRole('combobox', { name: 'Client destinataire' });
    await waitFor(() => expect(consignee).toHaveValue('CIMENCAM'));
    await user.click(screen.getByRole('button', { name: 'Effacer : Client destinataire' }));
    await user.click(save());

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledWith({ id: 501, data: { consignee_client_id: null } }));
  });
});
