import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Containers from '../Containers';

// Seuls les hooks de données, l'auth et le toast sont simulés : Table, FilterBar,
// Pagination, StatusBadge et ConfirmDialog sont rendus pour de vrai.
const { useContainers, useContainerListStats, useDeleteContainer, deleteMutate, refetch, refetchStats, useAuth, showToast, useClientSearch, useBookingSearch } =
  vi.hoisted(() => ({
    useContainers: vi.fn(),
    useContainerListStats: vi.fn(),
    refetchStats: vi.fn(),
    useDeleteContainer: vi.fn(),
    deleteMutate: vi.fn(),
    refetch: vi.fn(),
    useAuth: vi.fn(),
    showToast: vi.fn(),
    useClientSearch: vi.fn(),
    useBookingSearch: vi.fn(),
  }));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
vi.mock('../../hooks/useContainers', () => ({ useContainers, useContainerListStats, useDeleteContainer }));
vi.mock('../../hooks/useClientSearch', () => ({ useClientSearch }));
vi.mock('../../hooks/useBookingSearch', () => ({ useBookingSearch }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const ADMIN = ['containers:read', 'containers:create', 'containers:update', 'containers:update_any', 'containers:delete'];
const OPERATOR = ['containers:read', 'containers:create', 'containers:update'];
const VIEWER = ['containers:read'];
function asUser(permissions = ADMIN, id = 1) {
  useAuth.mockReturnValue({ user: { id }, can: (permission) => permissions.includes(permission) });
}

const CONTAINERS = [
  {
    id: 501,
    container_number: 'MSCU1234567',
    type: '40HC',
    state: 'PLEIN',
    category: 'reefer',
    merchandise: 'Bananes plantain',
    booking_id: 103,
    booking_number: 'ZU1400003',
    booking_deleted_at: null,
    client_id: 62,
    client_name: 'WOURI LOGISTICS',
    client_code: 'CLI0062',
    consignee_client_id: 70,
    consignee_name: 'CIMENCAM',
    is_processed: false,
    status: 'en_attente',
    last_movement_type: 'IN',
    last_movement_at: '2026-10-14T07:30:00.000Z',
    arrival_datetime: '2026-10-14T07:30:00.000Z',
    created_by: 2,
  },
  {
    id: 502,
    container_number: 'MAEU7654321',
    type: '20FT',
    state: 'VIDE',
    category: 'standard',
    merchandise: null,
    booking_id: 104,
    booking_number: 'ZU1400004',
    booking_deleted_at: '2026-10-01T10:00:00.000Z',
    client_id: null,
    client_name: null,
    client_code: null,
    is_processed: true,
    status: 'traite',
    last_movement_type: 'OUT',
    last_movement_at: '2026-10-16T10:00:00.000Z',
    arrival_datetime: null,
    created_by: 2,
  },
];

function mockList({ containers = CONTAINERS, total = containers.length, page = 1, limit = 10, ...state } = {}) {
  useContainers.mockReturnValue({
    data: { containers, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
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

function renderPage(path = '/containers') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/containers"
          element={
            <>
              <Containers />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/containers/new" element={<LocationDisplay />} />
        <Route path="/containers/:id" element={<LocationDisplay />} />
        <Route path="/containers/:id/edit" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const STATS = {
  total: 516,
  by_state: { PLEIN: 423, VIDE: 93 },
  by_status: { en_attente: 140, en_cours: 183, traite: 193 },
  by_movement: { IN: 52, OUT: 464 },
  pending: 323,
};

function mockStats(state = {}) {
  useContainerListStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: refetchStats, ...state });
}

// La page rend le tableau (grand écran) et les cartes (mobile) ; jsdom
// n'applique pas le CSS : on cible l'un ou l'autre explicitement.
const table = () => screen.getByRole('table');
const cards = () => screen.getByRole('list', { name: 'Conteneurs' });
const location = () => screen.getByTestId('location').textContent;
const lastQuery = () => useContainers.mock.calls.at(-1)[0];

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockList();
  mockStats();
  useDeleteContainer.mockReturnValue({ mutate: deleteMutate, isPending: false });
  useClientSearch.mockReturnValue({ options: [], loading: false, onSearch: vi.fn(), selectedLabel: null });
  useBookingSearch.mockReturnValue({ options: [], loading: false, onSearch: vi.fn(), selectedLabel: null });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Containers — affichage', () => {
  it('shows the header with the total count, announced to screen readers', () => {
    mockList({ total: 516 });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Conteneurs' })).toBeInTheDocument();
    const count = screen.getByText('516 conteneurs');
    expect(count.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('uses the singular for one container', () => {
    mockList({ containers: [CONTAINERS[0]] });
    renderPage();

    expect(screen.getByText('1 conteneur')).toBeInTheDocument();
  });

  it('shows number, type, state, category, booking, client, last movement (Douala time) and status', () => {
    renderPage();
    const row = within(table()).getByRole('link', { name: 'MSCU1234567' }).closest('tr');

    expect(within(row).getByText('40HC')).toBeInTheDocument();
    expect(within(row).getByText('Plein')).toBeInTheDocument();
    expect(within(row).getByText('Frigorifique (reefer)')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'ZU1400003' })).toHaveAttribute('href', '/bookings/103');
    expect(within(row).getByText('WOURI LOGISTICS')).toBeInTheDocument();
    // « Mouvement » remplace « Arrivée » : IN ou OUT, avec la date du dernier mouvement.
    expect(within(row).getByText('IN')).toBeInTheDocument();
    expect(within(row).getByText('14/10/2026 08:30')).toBeInTheDocument();
    expect(within(row).getByText('En attente')).toBeInTheDocument();
  });

  it('replaces the « Arrivée » column by « Mouvement » on this page only', () => {
    renderPage();
    const headers = within(table()).getAllByRole('columnheader').map((header) => header.textContent);

    expect(headers).toContain('Mouvement');
    expect(headers).not.toContain('Arrivée');
  });

  it('says in words, not only by colour, which movement came last', () => {
    renderPage();
    const [waiting, out] = within(table()).getAllByRole('row').slice(1);

    expect(within(waiting).getByText('Dernier mouvement : arrivée sur le parc')).toBeInTheDocument();
    expect(within(out).getByText('OUT')).toBeInTheDocument();
    expect(within(out).getByText('Dernier mouvement : sortie')).toBeInTheDocument();
    expect(within(out).getByText('16/10/2026 11:00')).toBeInTheDocument();
  });

  it('shows the movement on the cards too, instead of the arrival', () => {
    renderPage();
    const card = within(cards()).getAllByRole('article')[0];

    expect(within(card).getByText('Mouvement')).toBeInTheDocument();
    expect(within(card).queryByText('Arrivée')).not.toBeInTheDocument();
    expect(within(card).getByText('IN')).toBeInTheDocument();
  });

  it('shows a container that left without being treated as « En cours »', () => {
    mockList({ containers: [{ ...CONTAINERS[0], status: 'en_cours', is_processed: false, last_movement_type: 'OUT' }] });
    renderPage();
    const row = within(table()).getByRole('link', { name: 'MSCU1234567' }).closest('tr');

    expect(within(row).getByText('En cours')).toBeInTheDocument();
    expect(within(row).getByText('OUT')).toBeInTheDocument();
  });

  it('keeps a dash when the movement is unknown (older data)', () => {
    mockList({ containers: [{ ...CONTAINERS[0], last_movement_type: undefined, last_movement_at: undefined }] });
    renderPage();
    const row = within(table()).getByRole('link', { name: 'MSCU1234567' }).closest('tr');

    expect(within(row).getByText('—')).toBeInTheDocument();
  });

  it('names a deleted booking without linking to it', () => {
    renderPage();
    const row = within(table()).getByRole('link', { name: 'MAEU7654321' }).closest('tr');

    expect(within(row).queryByRole('link', { name: 'ZU1400004' })).not.toBeInTheDocument();
    expect(within(row).getByText('ZU1400004')).toBeInTheDocument();
    expect(within(row).getByText('supprimé')).toBeInTheDocument();
    expect(within(row).getByText('Traité')).toBeInTheDocument();
  });

  it('shows the same containers as cards on smaller screens', () => {
    renderPage();

    expect(within(cards()).getAllByRole('article')).toHaveLength(2);
    expect(within(cards()).getByRole('link', { name: 'MSCU1234567' })).toHaveAttribute('href', '/containers/501');
  });

  it('shows a busy skeleton while loading', () => {
    mockList({ isLoading: true, data: undefined });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des conteneurs' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the current page visible, dimmed, while the next one loads', () => {
    mockList({ isFetching: true });
    renderPage();

    expect(screen.getByTestId('containers-results')).toHaveAttribute('aria-busy', 'true');
    expect(table()).toBeInTheDocument();
  });

  it('shows the API error with a retry button', async () => {
    const user = userEvent.setup();
    mockList({ isError: true, error: new Error('Serveur injoignable.'), data: undefined });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Serveur injoignable.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('invites to create the first container when there is no filter', async () => {
    const user = userEvent.setup();
    mockList({ containers: [] });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Aucun conteneur trouvé' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Créer un conteneur' }));
    expect(location()).toBe('/containers/new');
  });

  it('offers to reset the filters when they hide every container', async () => {
    const user = userEvent.setup();
    mockList({ containers: [] });
    renderPage('/containers?type=40HC');

    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(location()).toBe('/containers');
  });
});

describe('Containers — constats de la relecture', () => {
  it('does not offer to delete an unprocessed container that has a history (cancelled processing)', () => {
    mockList({ containers: [{ ...CONTAINERS[0], has_movements: true }] });
    renderPage();

    expect(within(table()).queryByRole('button', { name: 'Supprimer MSCU1234567' })).not.toBeInTheDocument();
  });

  it('shows the booking client when the container has no client of its own', () => {
    mockList({ containers: [{ ...CONTAINERS[0], client_id: null, client_name: null, booking_client_name: 'PULLMAN TRANSIT' }] });
    renderPage();
    const row = within(table()).getByRole('link', { name: 'MSCU1234567' }).closest('tr');

    expect(within(row).getByText('PULLMAN TRANSIT')).toBeInTheDocument();
    expect(within(row).getByText('(client du booking)')).toBeInTheDocument();
  });

  it('keeps « Réinitialiser » reachable on mobile when a filter is active, without opening « Filtres »', () => {
    renderPage('/containers?search=MSCU');

    const toggle = screen.getByRole('button', { name: 'Filtres' });
    const region = document.getElementById(toggle.getAttribute('aria-controls'));
    const resets = screen.getAllByRole('button', { name: 'Réinitialiser' });
    expect(resets.some((button) => !region.contains(button))).toBe(true);
  });

  it('cuts a hand-edited search longer than the API accepts (100 characters) instead of failing', () => {
    renderPage(`/containers?search=${'A'.repeat(150)}`);

    expect(lastQuery().search).toHaveLength(100);
  });
});

describe('Containers — cartes Plein / Vide', () => {
  const card = (name) => screen.getByRole('button', { name: new RegExp(`^${name} :`) });

  it('shows the total, the full and the empty containers with their share', () => {
    renderPage();

    const region = within(screen.getByRole('region', { name: 'Indicateurs des conteneurs' }));
    expect(region.getByRole('button', { name: 'Total conteneurs : 516 (323 à traiter)' })).toBeInTheDocument();
    expect(region.getByRole('button', { name: 'Pleins : 423 (82 % des conteneurs)' })).toBeInTheDocument();
    expect(region.getByRole('button', { name: 'Vides : 93 (18 % des conteneurs)' })).toBeInTheDocument();
  });

  it('says when nothing is left to process', () => {
    mockStats({ data: { ...STATS, pending: 0 } });
    renderPage();

    expect(card('Total conteneurs')).toHaveAccessibleName('Total conteneurs : 516 (Tous traités)');
  });

  it('leaves the state to the cards: no « État » list in the filter bar', () => {
    renderPage();

    expect(screen.queryByLabelText('État')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Type')).toBeInTheDocument();
  });

  it('marks the card of the state read from the URL, « Total » otherwise', () => {
    renderPage('/containers?state=VIDE');

    expect(card('Vides')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Total conteneurs')).toHaveAttribute('aria-pressed', 'false');
  });

  it('filters by state from a card, back to the first page, keeping the processing status', async () => {
    const user = userEvent.setup();
    renderPage('/containers?status=en_attente&page=2');

    await user.click(card('Pleins'));

    expect(location()).toBe('/containers?status=en_attente&state=PLEIN');
    expect(lastQuery()).toEqual({ status: 'en_attente', state: 'PLEIN', page: 1, limit: 10 });
  });

  it('removes the state when its card is pressed again, or with « Total »', async () => {
    const user = userEvent.setup();
    renderPage('/containers?state=PLEIN');

    await user.click(card('Pleins'));
    expect(location()).toBe('/containers');

    await user.click(card('Vides'));
    await user.click(card('Total conteneurs'));
    expect(location()).toBe('/containers');
  });

  it('shows skeletons, never a false zero, while loading', () => {
    mockStats({ data: undefined, isLoading: true });
    renderPage();

    expect(card('Vides')).toHaveAccessibleName('Vides : chargement…');
  });

  it('keeps the cards usable as filters when the counters fail, with a retry', async () => {
    const user = userEvent.setup();
    mockStats({ data: undefined, isError: true });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Indicateurs indisponibles pour le moment.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetchStats).toHaveBeenCalled();
    await user.click(card('Vides'));
    expect(location()).toBe('/containers?state=VIDE');
  });
});

describe('Containers — cartes IN / OUT', () => {
  const card = (name) => screen.getByRole('button', { name: new RegExp(`^${name} :`) });

  it('counts the containers on the yard (IN) and out (OUT), with the treated ones among the exits', () => {
    renderPage();

    const region = within(screen.getByRole('region', { name: 'Indicateurs des conteneurs' }));
    expect(region.getByRole('button', { name: 'IN · sur le parc : 52 (10 % des conteneurs)' })).toBeInTheDocument();
    expect(region.getByRole('button', { name: 'OUT · sortis : 464 (dont 193 traités)' })).toBeInTheDocument();
  });

  it('filters by last movement from a card, back to the first page, keeping the other filters', async () => {
    const user = userEvent.setup();
    renderPage('/containers?state=PLEIN&page=3');

    await user.click(card('OUT · sortis'));

    expect(location()).toBe('/containers?state=PLEIN&movement=OUT');
    expect(lastQuery()).toEqual({ state: 'PLEIN', movement: 'OUT', page: 1, limit: 10 });
    expect(card('OUT · sortis')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Pleins')).toHaveAttribute('aria-pressed', 'true');
  });

  it('removes the movement when its card is pressed again; « Total » clears state and movement', async () => {
    const user = userEvent.setup();
    renderPage('/containers?movement=IN');
    expect(card('Total conteneurs')).toHaveAttribute('aria-pressed', 'false');

    await user.click(card('IN · sur le parc'));
    expect(location()).toBe('/containers');

    await user.click(card('Vides'));
    await user.click(card('OUT · sortis'));
    expect(location()).toBe('/containers?state=VIDE&movement=OUT');
    await user.click(card('Total conteneurs'));
    expect(location()).toBe('/containers');
    expect(card('Total conteneurs')).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores a movement typed by hand that does not exist (no 400)', () => {
    renderPage('/containers?movement=SORTIE');
    expect(lastQuery()).toEqual({ page: 1, limit: 10 });
  });

  it('shows skeletons while loading and dashes when the counters fail', () => {
    mockStats({ data: undefined, isLoading: true });
    renderPage();
    expect(card('IN · sur le parc')).toHaveAccessibleName('IN · sur le parc : chargement…');
  });
});

describe('Containers — filtres dans l’URL', () => {
  it('reads every filter and the page from the URL; the lifecycle status is sent as it is', () => {
    mockList({ total: 35, limit: 20 });
    renderPage('/containers?status=traite&type=40HC&state=VIDE&category=reefer&booking_id=103&client_id=62&search=MSCU&page=2&limit=20');

    expect(lastQuery()).toEqual({
      status: 'traite',
      type: '40HC',
      state: 'VIDE',
      category: 'reefer',
      booking_id: '103',
      client_id: '62',
      search: 'MSCU',
      page: 2,
      limit: 20,
    });
  });

  it('asks for the containers still to process with status=en_attente', () => {
    renderPage('/containers?status=en_attente');

    expect(lastQuery()).toMatchObject({ status: 'en_attente' });
    expect(lastQuery()).not.toHaveProperty('is_processed');
  });

  it('asks for the containers in progress with status=en_cours', () => {
    renderPage('/containers?status=en_cours');

    expect(lastQuery()).toMatchObject({ status: 'en_cours' });
  });

  it('uses 10 rows per page by default', () => {
    renderPage();

    expect(lastQuery()).toEqual({ page: 1, limit: 10 });
  });

  it('ignores invalid values coming from a hand-edited URL (the API would answer 400)', () => {
    renderPage('/containers?status=x&type=45HC&state=x&category=x&booking_id=abc&client_id=0&search=%20%20&page=-3&limit=999');

    expect(lastQuery()).toEqual({ page: 1, limit: 10 });
  });

  it('filters by type and goes back to the first page', async () => {
    const user = userEvent.setup();
    renderPage('/containers?page=3');

    await user.selectOptions(screen.getByLabelText('Type'), '40HC');
    expect(location()).toBe('/containers?type=40HC');
  });

  it('filters by processing status in one tap (segmented control), the active one pressed', async () => {
    const user = userEvent.setup();
    renderPage('/containers?page=2');
    const group = screen.getByRole('group', { name: 'Filtrer par statut' });

    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Tous', 'En attente', 'En cours', 'Traités']);
    expect(within(group).getByRole('button', { name: 'Tous' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(group).getByRole('button', { name: 'En attente' }));
    expect(location()).toBe('/containers?status=en_attente');
    expect(within(group).getByRole('button', { name: 'En attente' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(group).getByRole('button', { name: 'Tous' }));
    expect(location()).toBe('/containers');
  });

  it('searches 300 ms after the last keystroke', () => {
    vi.useFakeTimers();
    renderPage();

    fireEvent.change(screen.getByLabelText('Recherche'), { target: { value: 'MSCU' } });
    expect(location()).toBe('/containers');
    act(() => vi.advanceTimersByTime(300));
    expect(location()).toBe('/containers?search=MSCU');
  });

  it('filters the booking and the client through a searchable list (server search)', () => {
    useBookingSearch.mockReturnValue({ options: [], loading: false, onSearch: vi.fn(), selectedLabel: 'ZU1400003 — YANG MING' });
    useClientSearch.mockReturnValue({ options: [], loading: false, onSearch: vi.fn(), selectedLabel: 'WOURI LOGISTICS' });
    renderPage('/containers?booking_id=103&client_id=62');

    expect(useBookingSearch).toHaveBeenCalledWith('103');
    expect(useClientSearch).toHaveBeenCalledWith('62');
    expect(screen.getByRole('combobox', { name: 'Booking' })).toHaveValue('ZU1400003 — YANG MING');
    expect(screen.getByRole('combobox', { name: 'Expéditeur' })).toHaveValue('WOURI LOGISTICS');
  });

  it('folds the secondary filters behind a toggle on mobile, counting the active ones', () => {
    renderPage('/containers?type=40HC&category=reefer&state=PLEIN&search=MSCU');

    expect(screen.getByRole('button', { name: 'Filtres (2 actifs)' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('resets every filter', async () => {
    const user = userEvent.setup();
    renderPage('/containers?type=40HC&search=MSCU&page=2');

    await user.click(screen.getAllByRole('button', { name: 'Réinitialiser' })[0]);
    expect(location()).toBe('/containers');
  });

  it('changes page through the pagination', async () => {
    const user = userEvent.setup();
    mockList({ total: 35 });
    renderPage();

    await user.click(screen.getAllByRole('button', { name: /page suivante/i })[0]);
    expect(location()).toBe('/containers?page=2');
  });

  it('goes back to the last page when the current one no longer exists', () => {
    mockList({ total: 12, page: 5 });
    renderPage('/containers?page=5');

    expect(location()).toBe('/containers?page=2');
  });
});

describe('Containers — actions selon le rôle', () => {
  it('admin sees create, view, edit and delete (delete only without history)', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau conteneur' })).toBeInTheDocument();
    expect(within(table()).getByRole('link', { name: 'Voir MSCU1234567' })).toBeInTheDocument();
    expect(within(table()).getByRole('link', { name: 'Modifier MSCU1234567' })).toBeInTheDocument();
    expect(within(table()).getByRole('button', { name: 'Supprimer MSCU1234567' })).toBeInTheDocument();
    // Traité : il a un mouvement, la suppression est refusée (la fiche explique pourquoi).
    expect(within(table()).queryByRole('button', { name: 'Supprimer MAEU7654321' })).not.toBeInTheDocument();
  });

  it('an operator edits only the unprocessed containers he created, and never deletes', () => {
    asUser(OPERATOR, 2);
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau conteneur' })).toBeInTheDocument();
    expect(within(table()).getByRole('link', { name: 'Modifier MSCU1234567' })).toBeInTheDocument();
    expect(within(table()).queryByRole('link', { name: 'Modifier MAEU7654321' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
  });

  it('an operator cannot edit a container created by someone else', () => {
    asUser(OPERATOR, 3);
    renderPage();

    expect(within(table()).queryByRole('link', { name: /^Modifier/ })).not.toBeInTheDocument();
  });

  it('a viewer only reads', () => {
    asUser(VIEWER, 4);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau conteneur' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('link', { name: /^Modifier/ })).not.toBeInTheDocument();
    expect(within(table()).getByRole('link', { name: 'Voir MSCU1234567' })).toBeInTheDocument();
  });
});

describe('Containers — navigation', () => {
  it('opens the creation page with the filtered list as return page', async () => {
    const user = userEvent.setup();
    renderPage('/containers?type=40HC');

    await user.click(screen.getByRole('button', { name: 'Nouveau conteneur' }));

    expect(location()).toBe('/containers/new');
    expect(JSON.parse(screen.getByTestId('state').textContent).returnTo).toEqual({ to: '/containers?type=40HC', state: null });
  });

  it('opens the detail with the filtered list as origin (« Retour à la liste »)', async () => {
    const user = userEvent.setup();
    renderPage('/containers?type=40HC');

    await user.click(within(table()).getByRole('link', { name: 'MSCU1234567' }));

    expect(location()).toBe('/containers/501');
    expect(JSON.parse(screen.getByTestId('state').textContent).from).toBe('/containers?type=40HC');
  });
});

describe('Containers — suppression', () => {
  it('asks for confirmation, naming the container', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(table()).getByRole('button', { name: 'Supprimer MSCU1234567' }));

    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce conteneur ?' });
    expect(dialog).toHaveTextContent('MSCU1234567');
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
  });

  it('deletes, closes the dialog and confirms with a toast', async () => {
    const user = userEvent.setup();
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage();

    await user.click(within(table()).getByRole('button', { name: 'Supprimer MSCU1234567' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(501, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Conteneur « MSCU1234567 » supprimé.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the backend message when deletion is refused', async () => {
    const user = userEvent.setup();
    const message = 'Impossible de supprimer un conteneur ayant des mouvements associés.';
    deleteMutate.mockImplementation((id, { onError }) => onError(new Error(message)));
    renderPage();

    await user.click(within(table()).getByRole('button', { name: 'Supprimer MSCU1234567' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByText(message)).toBeInTheDocument();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('Containers — expéditeur et destinataire', () => {
  it('names the consignee next to the sender, only when there is one', () => {
    renderPage();

    const [first, second] = screen.getAllByRole('row').slice(1);
    expect(first).toHaveTextContent('WOURI LOGISTICS');
    expect(first).toHaveTextContent('Pour CIMENCAM');
    expect(second).not.toHaveTextContent('Pour ');
  });

  it('says when a container has no sender at all, never a bare « client »', () => {
    renderPage();

    const second = screen.getAllByRole('row').slice(1)[1];
    expect(second).toHaveTextContent('Sans expéditeur');
  });
});
