import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Bookings from '../Bookings';
import LocationProbe from '../../test/LocationProbe';

// Hooks de données, auth et toast simulés ; Table, FilterBar, Combobox,
// Pagination, StatusBadge et ConfirmDialog sont rendus pour de vrai.
const {
  useBookings,
  useBookingListStats,
  useDeleteBooking,
  useShippingCompanies,
  useClientSearch,
  clientSearch,
  deleteMutate,
  refetch,
  refetchStats,
  useAuth,
  showToast,
} = vi.hoisted(() => ({
    useAuth: vi.fn(),
    useBookings: vi.fn(),
    useBookingListStats: vi.fn(),
    refetchStats: vi.fn(),
    useDeleteBooking: vi.fn(),
    useShippingCompanies: vi.fn(),
    useClientSearch: vi.fn(),
    clientSearch: vi.fn(),
    deleteMutate: vi.fn(),
    refetch: vi.fn(),
    showToast: vi.fn(),
  }));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
vi.mock('../../hooks/useBookings', () => ({ useBookings, useBookingListStats, useDeleteBooking, useShippingCompanies }));
vi.mock('../../hooks/useClientSearch', () => ({ useClientSearch }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const ADMIN = ['bookings:read', 'bookings:create', 'bookings:update', 'bookings:delete'];
const SUPERVISOR = ['bookings:read', 'bookings:create', 'bookings:update'];
const VIEWER = ['bookings:read'];
function asUser(permissions = ADMIN) {
  useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
}

const BOOKINGS = [
  {
    id: 7,
    booking_number: 'BK9900001',
    shipping_company: 'MAERSK',
    client_id: 5,
    client_name: 'CLIENT ALPHA',
    client_code: 'CLI0005',
    start_date: '2026-04-01',
    end_date: '2026-04-15',
    status: 'retard',
  },
  {
    id: 8,
    booking_number: 'BK9900002',
    shipping_company: 'MSC',
    client_id: 6,
    client_name: 'CLIENT BETA',
    client_code: 'CLI0006',
    start_date: '2026-05-01',
    end_date: null,
    status: 'en_cours',
  },
];

function mockList({ bookings = BOOKINGS, total = bookings.length, page = 1, limit = 10, ...state } = {}) {
  useBookings.mockReturnValue({
    data: { bookings, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

const STATS = { total: 114, by_status: { en_attente: 12, en_cours: 35, retard: 44, cloture: 23 }, remaining_containers: 323, late_containers: 109 };

function mockStats(state = {}) {
  useBookingListStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: refetchStats, ...state });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPage(path = '/bookings') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/bookings"
          element={
            <>
              <Bookings />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/bookings/new" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const table = () => screen.getByRole('table');
const location = () => screen.getByTestId('location').textContent;
const lastFilters = () => useBookings.mock.calls.at(-1)[0];

beforeEach(() => {
  vi.clearAllMocks();
  mockList();
  mockStats();
  useDeleteBooking.mockReturnValue({ mutate: deleteMutate, isPending: false });
  useShippingCompanies.mockReturnValue({ data: ['CMA CGM', 'MAERSK', 'MSC'] });
  useClientSearch.mockImplementation((selectedId) => ({
    options: [
      { value: '5', label: 'CLIENT ALPHA', hint: 'CLI0005' },
      { value: '6', label: 'CLIENT BETA', hint: 'CLI0006' },
    ],
    loading: false,
    onSearch: clientSearch,
    selectedLabel: selectedId === '5' ? 'CLIENT ALPHA' : null,
  }));
  asUser();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Bookings — liste', () => {
  it('shows the header with the total count', () => {
    mockList({ total: 114 });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Bookings' })).toBeInTheDocument();
    expect(screen.getByText('114 bookings')).toBeInTheDocument();
  });

  it('shows number (link), company, client (link with code), period and computed status', () => {
    renderPage();

    const rows = within(table()).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('link', { name: 'BK9900001' })).toHaveAttribute('href', '/bookings/7');
    expect(rows[1]).toHaveTextContent('MAERSK');
    expect(within(rows[1]).getByRole('link', { name: 'CLIENT ALPHA' })).toHaveAttribute('href', '/clients/5');
    expect(rows[1]).toHaveTextContent('CLI0005');
    expect(rows[1]).toHaveTextContent('01/04/2026');
    expect(rows[1]).toHaveTextContent('15/04/2026');
    expect(rows[1]).toHaveTextContent('En retard');
    // Pas de date de fin : « Sans fin » plutôt qu'un vide.
    expect(rows[2]).toHaveTextContent('Sans date de fin');
  });

  it('shows the same bookings as cards on smaller screens', () => {
    renderPage();

    expect(screen.getAllByRole('link', { name: 'BK9900001' })).toHaveLength(2);
  });

  it('gives each card the company, the client, the period and the containers attached / planned', () => {
    mockList({
      bookings: [
        { ...BOOKINGS[0], attached_count: 4, planned_quantity: 6 },
        { ...BOOKINGS[1], attached_count: 1, planned_quantity: null },
      ],
    });
    renderPage();

    const [first, second] = screen.getAllByRole('article');
    expect(first).toHaveTextContent('MAERSK');
    expect(within(first).getByRole('link', { name: 'CLIENT ALPHA' })).toHaveAttribute('href', '/clients/5');
    expect(first).toHaveTextContent('CLI0005');
    expect(first).toHaveTextContent('4 rattachés sur 6 prévus');
    // Sans quantité prévue (bookings anciens) : les rattachés seulement.
    expect(second).toHaveTextContent('1 rattaché');
    expect(second).not.toHaveTextContent('prévu');
  });

  it('shows a busy skeleton while loading', () => {
    mockList({ bookings: [], data: undefined, isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des bookings' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the current page visible, dimmed, while the next one loads', () => {
    mockList({ isFetching: true });
    renderPage();

    expect(screen.getByTestId('bookings-results')).toHaveAttribute('aria-busy', 'true');
    expect(within(table()).getAllByRole('row')).toHaveLength(3);
  });

  it('shows the API error with a retry button', async () => {
    mockList({ isError: true, error: new Error('Erreur interne du serveur.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('Bookings — état vide', () => {
  it('invites to create the first booking when there is no filter', async () => {
    mockList({ bookings: [] });
    renderPage();

    expect(screen.getByText('Aucun booking trouvé')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un booking' }));
    expect(location()).toBe('/bookings/new');
  });

  it('offers to reset the filters when they hide every booking', async () => {
    mockList({ bookings: [] });
    renderPage('/bookings?status=retard&search=ZZZ');

    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));

    expect(location()).toBe('/bookings');
  });
});

describe('Bookings — cartes de statut', () => {
  const card = (name) => screen.getByRole('button', { name: new RegExp(`^${name} :`) });

  it('shows every status with its count, its share and the containers left', () => {
    renderPage();

    const cards = within(screen.getByRole('region', { name: 'Indicateurs des bookings' }));
    expect(cards.getByRole('button', { name: 'Total bookings : 114 (323 conteneurs à traiter)' })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: 'En attente : 12 (11 % des bookings)' })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: 'En cours : 35 (31 % des bookings)' })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: 'En retard : 44 (109 conteneurs en attente)' })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: 'Clôturés : 23 (20 % des bookings)' })).toBeInTheDocument();
  });

  it('says when no booking is late', () => {
    mockStats({ data: { ...STATS, by_status: { ...STATS.by_status, retard: 0 }, late_containers: 0 } });
    renderPage();

    expect(card('En retard')).toHaveAccessibleName('En retard : 0 (Aucun retard)');
  });

  it('marks « Total » as the active card without a status filter', () => {
    renderPage();

    expect(card('Total bookings')).toHaveAttribute('aria-pressed', 'true');
    expect(card('En retard')).toHaveAttribute('aria-pressed', 'false');
  });

  it('filters on the bookings that have not started (« En attente »), from the card and from the URL', async () => {
    renderPage('/bookings?status=en_attente');

    // Une adresse saisie à la main avec ce statut est conservée, pas nettoyée.
    expect(lastFilters()).toEqual({ status: 'en_attente', page: 1, limit: 10 });
    expect(card('En attente')).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(card('En cours'));
    expect(location()).toBe('/bookings?status=en_cours');
  });

  it('marks the card of the status read from the URL', () => {
    renderPage('/bookings?status=cloture');

    expect(card('Clôturés')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Total bookings')).toHaveAttribute('aria-pressed', 'false');
  });

  it('filters by status from a card, back to the first page, keeping the other filters', async () => {
    renderPage('/bookings?search=BK&page=2');

    await userEvent.click(card('En retard'));

    expect(location()).toBe('/bookings?search=BK&status=retard');
    expect(lastFilters()).toEqual({ status: 'retard', search: 'BK', page: 1, limit: 10 });
  });

  it('removes the status when its card is pressed again, or with « Total »', async () => {
    renderPage('/bookings?status=retard&search=BK');

    await userEvent.click(card('En retard'));
    expect(location()).toBe('/bookings?search=BK');

    await userEvent.click(card('En cours'));
    await userEvent.click(card('Total bookings'));
    expect(location()).toBe('/bookings?search=BK');
  });

  it('shows skeletons, never a false zero, while loading', () => {
    mockStats({ data: undefined, isLoading: true });
    renderPage();

    expect(card('En retard')).toHaveAccessibleName('En retard : chargement…');
    expect(card('En retard')).toHaveAttribute('aria-busy', 'true');
  });

  it('keeps the cards usable as filters when the counters fail, with a retry', async () => {
    mockStats({ data: undefined, isError: true });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Indicateurs indisponibles pour le moment.');
    expect(card('En retard')).toHaveAccessibleName('En retard : —');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetchStats).toHaveBeenCalled();
    await userEvent.click(card('En retard'));
    expect(location()).toBe('/bookings?status=retard');
  });
});

describe('Bookings — filtres dans l’URL', () => {
  it('reads every filter, the page and the size from the URL (10 per page by default)', () => {
    mockList({ total: 200, page: 2, limit: 20 });
    renderPage('/bookings?status=retard&shipping_company=MSC&client_id=5&search=BK&page=2&limit=20');

    expect(lastFilters()).toEqual({ status: 'retard', shipping_company: 'MSC', client_id: '5', search: 'BK', page: 2, limit: 20 });
    expect(screen.getByRole('combobox', { name: 'Compagnie maritime' })).toHaveValue('MSC');
    expect(screen.getByRole('combobox', { name: 'Client' })).toHaveValue('CLIENT ALPHA');
  });

  it('uses 10 rows per page by default', () => {
    renderPage();

    expect(lastFilters()).toEqual({ page: 1, limit: 10 });
  });

  it('ignores invalid values from a hand-edited URL (the API would answer 400)', () => {
    renderPage('/bookings?status=perdu&client_id=abc&page=-1&limit=5000');

    expect(lastFilters()).toEqual({ page: 1, limit: 10 });
  });

  it('leaves the status to the cards: no « Statut » list in the filter bar', () => {
    renderPage();

    expect(screen.queryByLabelText('Statut')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Recherche')).toBeInTheDocument();
  });

  it('searches a shipping company in the combobox, then filters on it', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('combobox', { name: 'Compagnie maritime' }), 'ms');
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((option) => option.textContent)).toEqual(['MSC']);
    await userEvent.keyboard('{Enter}');

    expect(location()).toBe('/bookings?shipping_company=MSC');
  });

  it('searches a client on the server, then filters on it', async () => {
    renderPage();

    await userEvent.type(screen.getByRole('combobox', { name: 'Client' }), 'alp');
    expect(clientSearch).toHaveBeenLastCalledWith('alp');
    await userEvent.click(screen.getByRole('option', { name: /CLIENT ALPHA/ }));

    expect(location()).toBe('/bookings?client_id=5');
  });

  it('clears a combobox filter with its button', async () => {
    renderPage('/bookings?client_id=5');

    await userEvent.click(screen.getByRole('button', { name: 'Effacer : Client' }));

    expect(location()).toBe('/bookings');
  });

  it('searches 300 ms after the last keystroke', () => {
    vi.useFakeTimers();
    renderPage();

    fireEvent.change(screen.getByLabelText('Recherche'), { target: { value: 'BK99' } });
    expect(location()).toBe('/bookings');
    act(() => vi.advanceTimersByTime(300));

    expect(location()).toBe('/bookings?search=BK99');
  });

  it('resets every filter', async () => {
    renderPage('/bookings?status=retard&client_id=5');

    // Barre repliable : un bouton sur mobile (toujours accessible), un sur grand écran.
    await userEvent.click(screen.getAllByRole('button', { name: 'Réinitialiser' })[0]);

    expect(location()).toBe('/bookings');
  });

  it('pages forward and changes the page size', async () => {
    mockList({ total: 45 });
    renderPage('/bookings?status=retard');

    await userEvent.click(screen.getByRole('button', { name: /suivant/i }));
    expect(location()).toBe('/bookings?status=retard&page=2');

    await userEvent.selectOptions(screen.getByLabelText('Lignes par page'), '20');
    expect(location()).toBe('/bookings?status=retard&limit=20');
  });

  it('goes back to the last page when the current one no longer exists', () => {
    mockList({ bookings: [], total: 15, page: 3 });
    renderPage('/bookings?page=3');

    expect(location()).toBe('/bookings?page=2');
  });
});

describe('Bookings — droits', () => {
  it('admin sees create, view, edit and delete', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau booking' })).toBeInTheDocument();
    const firstRow = within(table()).getAllByRole('row')[1];
    expect(within(firstRow).getByRole('link', { name: 'Voir BK9900001' })).toHaveAttribute('href', '/bookings/7');
    expect(within(firstRow).getByRole('link', { name: 'Modifier BK9900001' })).toHaveAttribute('href', '/bookings/7/edit');
    expect(within(firstRow).getByRole('button', { name: 'Supprimer BK9900001' })).toBeInTheDocument();
  });

  it("le superviseur crée et modifie, sans supprimer (réservé à l'admin)", () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau booking' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Modifier/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
  });

  it('le lecteur consulte : ni création, ni modification, ni suppression', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau booking' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Modifier/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
  });

  it('opens the creation page', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau booking' }));

    expect(location()).toBe('/bookings/new');
  });
});

describe('Bookings — suppression', () => {
  async function openDialog() {
    renderPage();
    const firstRow = within(table()).getAllByRole('row')[1];
    await userEvent.click(within(firstRow).getByRole('button', { name: 'Supprimer BK9900001' }));
    return screen.getByRole('dialog', { name: 'Supprimer ce booking ?' });
  }

  it('asks for confirmation, naming the booking', async () => {
    const dialog = await openDialog();

    expect(dialog).toHaveTextContent('BK9900001');
    expect(deleteMutate).not.toHaveBeenCalled();
  });

  it('cancels without deleting', async () => {
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteMutate).not.toHaveBeenCalled();
  });

  it('deletes, closes the dialog and confirms with a toast', async () => {
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(7, expect.any(Object));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith('Booking « BK9900001 » supprimé.');
  });

  it('keeps the dialog open with the API reason when deletion is refused (409)', async () => {
    deleteMutate.mockImplementation((id, { onError }) =>
      onError(new Error('Impossible de supprimer cette réservation : 3 conteneur(s) non traité(s).'))
    );
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('3 conteneur(s) non traité(s)');
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('Bookings — formulaires ouverts d’ici : « Annuler » y ramène', () => {
  function renderWithForms(entry) {
    return render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/bookings/new" element={<LocationProbe />} />
          <Route path="/bookings/:id/edit" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('Nouveau booking transmet la liste filtrée comme page de retour', async () => {
    renderWithForms('/bookings?status=retard');

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau booking' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/new');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/bookings?status=retard');
  });

  it('Modifier (tableau et cartes) transmet la liste filtrée', async () => {
    renderWithForms('/bookings?status=retard');

    const [tableLink, cardLink] = screen.getAllByRole('link', { name: 'Modifier BK9900001' });
    expect(tableLink).toBeDefined();
    expect(cardLink).toBeDefined();
    await userEvent.click(cardLink);

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/7/edit');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/bookings?status=retard');
  });
});

describe('Bookings — la fiche client ouverte d’ici y ramène', () => {
  it('the client link carries the filtered list as origin', async () => {
    render(
      <MemoryRouter initialEntries={['/bookings?status=retard']}>
        <Routes>
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/clients/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(within(table()).getAllByRole('link', { name: 'CLIENT ALPHA' })[0]);

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/5');
    expect(screen.getByTestId('from')).toHaveTextContent('/bookings?status=retard');
  });
});
