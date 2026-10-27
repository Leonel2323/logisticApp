import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Clients from '../Clients';
import LocationProbe from '../../test/LocationProbe';

// Seuls les hooks de données, l'auth et le toast sont simulés : Table,
// FilterBar, Pagination, StatusBadge et ConfirmDialog sont rendus pour de vrai.
const { useClients, useClientListStats, useDeleteClient, deleteMutate, refetch, refetchStats, useAuth, showToast } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useClients: vi.fn(),
  useClientListStats: vi.fn(),
  refetchStats: vi.fn(),
  useDeleteClient: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
vi.mock('../../hooks/useClients', () => ({ useClients, useClientListStats, useDeleteClient }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const ADMIN = ['clients:read', 'clients:create', 'clients:update', 'clients:delete'];
const SUPERVISOR = ['clients:read', 'clients:create', 'clients:update'];
const VIEWER = ['clients:read'];
function asUser(permissions = ADMIN) {
  useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
}

const CLIENTS = [
  {
    id: 7,
    code: 'CLI0007',
    name: 'PULLMAN TRANSIT',
    type: 'intermediaire',
    phone: '+237699001122',
    phone_2: '+237677001122',
    email: 'contact@pullman.cm',
    city: 'Douala',
    region: 'Littoral',
  },
  { id: 8, code: 'CLI0008', name: 'SOCAMAR', type: 'imp_exp', phone: null, phone_2: null, email: null, city: null, region: null },
];

function mockList({ clients = CLIENTS, total = clients.length, page = 1, limit = 20, ...state } = {}) {
  useClients.mockReturnValue({
    data: { clients, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    isLoading: false,
    isFetching: false,
    isPlaceholderData: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPage(path = '/clients') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/clients"
          element={
            <>
              <Clients />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/clients/new" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const STATS = { total: 52, by_type: { intermediaire: 15, imp_exp: 18, hinterland: 0, particulier: 19 } };

function mockStats(state = {}) {
  useClientListStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: refetchStats, ...state });
}

// La page rend le tableau (grand écran) et les cartes (mobile) ; jsdom
// n'applique pas le CSS, on cible donc le tableau.
const table = () => screen.getByRole('table');
const location = () => screen.getByTestId('location').textContent;
const lastFilters = () => useClients.mock.calls.at(-1)[0];

beforeEach(() => {
  vi.clearAllMocks();
  mockList();
  mockStats();
  useDeleteClient.mockReturnValue({ mutate: deleteMutate, isPending: false });
  asUser();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Clients — liste', () => {
  it('shows the header with the total count', () => {
    mockList({ total: 52 });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeInTheDocument();
    expect(screen.getByText('52 clients')).toBeInTheDocument();
  });

  it('uses the singular for one client', () => {
    mockList({ clients: [CLIENTS[0]], total: 1 });
    renderPage();

    expect(screen.getByText('1 client')).toBeInTheDocument();
  });

  it('shows code, name link, type badge, readable phone and city', () => {
    renderPage();

    const rows = within(table()).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('CLI0007');
    expect(within(rows[1]).getByRole('link', { name: 'PULLMAN TRANSIT' })).toHaveAttribute('href', '/clients/7');
    expect(rows[1]).toHaveTextContent('Intermédiaire');
    expect(within(rows[1]).getByRole('link', { name: /\+237 6 99 00 11 22/ })).toHaveAttribute('href', 'tel:+237699001122');
    expect(rows[1]).toHaveTextContent('Douala');
    // Pas de téléphone ni de ville : tiret.
    expect(rows[2]).toHaveTextContent('IMP/EXP');
    expect(within(rows[2]).getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('shows letter-only initials in the avatar (an order number is not an initial)', () => {
    mockList({ clients: [{ ...CLIENTS[0], name: 'SONARA 1' }, { ...CLIENTS[1], name: 'GOLFE DE GUINEE SARL 2' }] });
    renderPage();

    const rows = within(table()).getAllByRole('row');
    expect(within(rows[1]).getByText('SO')).toBeInTheDocument();
    expect(within(rows[2]).getByText('GD')).toBeInTheDocument();
  });

  it('mentions the second phone number', () => {
    renderPage();

    expect(within(table()).getByText('+1 numéro')).toBeInTheDocument();
  });

  it('shows the same clients as cards on smaller screens', () => {
    renderPage();

    expect(screen.getAllByRole('link', { name: 'PULLMAN TRANSIT' })).toHaveLength(2);
  });

  it('shows a busy skeleton while loading', () => {
    mockList({ clients: [], data: undefined, isLoading: true });
    renderPage();

    const region = screen.getByRole('status', { name: 'Chargement des clients' });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the current page visible, dimmed, while the next one loads', () => {
    mockList({ isFetching: true, isPlaceholderData: true });
    renderPage();

    expect(screen.getByTestId('clients-results')).toHaveAttribute('aria-busy', 'true');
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

describe('Clients — état vide', () => {
  it('invites to create the first client when there is no filter', async () => {
    mockList({ clients: [] });
    renderPage();

    expect(screen.getByText('Aucun client trouvé')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Créer un client' }));
    expect(location()).toBe('/clients/new');
  });

  it('offers to reset the filters when they hide every client', async () => {
    mockList({ clients: [] });
    renderPage('/clients?type=particulier&search=ZZZ');

    expect(screen.getByText('Aucun client trouvé')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(location()).toBe('/clients');
  });

  it('hides the pagination when there is nothing to page', () => {
    mockList({ clients: [] });
    renderPage();

    expect(screen.queryByRole('button', { name: /suivant/i })).not.toBeInTheDocument();
  });
});

describe('Clients — cartes de type', () => {
  const card = (name) => screen.getByRole('button', { name: new RegExp(`^${name} :`) });

  it('shows every category with its count and its share', () => {
    renderPage();

    const cards = within(screen.getByRole('region', { name: 'Indicateurs des clients' }));
    expect(cards.getByRole('button', { name: 'Total : 52 (Toutes catégories confondues)' })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: "IMP/EXP : 18 (35 % de l'ensemble)" })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: "Hinterland : 0 (0 % de l'ensemble)" })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: "Intermédiaires : 15 (29 % de l'ensemble)" })).toBeInTheDocument();
    expect(cards.getByRole('button', { name: "Particuliers : 19 (37 % de l'ensemble)" })).toBeInTheDocument();
  });

  it('marks « Total » as the active card without a type filter', () => {
    renderPage();

    expect(card('Total')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Particuliers')).toHaveAttribute('aria-pressed', 'false');
  });

  it('filters by type from a card, back to the first page, keeping the search', async () => {
    renderPage('/clients?search=PULL&page=3');

    await userEvent.click(card('Particuliers'));

    expect(location()).toBe('/clients?search=PULL&type=particulier');
    expect(lastFilters()).toEqual({ type: 'particulier', search: 'PULL', page: 1, limit: 10 });
  });

  it('removes the type when its card is pressed again, or with « Total »', async () => {
    renderPage('/clients?type=imp_exp');

    await userEvent.click(card('IMP/EXP'));
    expect(location()).toBe('/clients');

    await userEvent.click(card('Intermédiaires'));
    expect(location()).toBe('/clients?type=intermediaire');
    await userEvent.click(card('Total'));
    expect(location()).toBe('/clients');
  });

  it('shows skeletons, never a false zero, while loading', () => {
    mockStats({ data: undefined, isLoading: true });
    renderPage();

    expect(card('Intermédiaires')).toHaveAccessibleName('Intermédiaires : chargement…');
  });

  it('keeps the cards usable as filters when the counters fail, with a retry', async () => {
    mockStats({ data: undefined, isError: true });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Indicateurs indisponibles pour le moment.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetchStats).toHaveBeenCalled();
    await userEvent.click(card('Particuliers'));
    expect(location()).toBe('/clients?type=particulier');
  });
});

describe('Clients — filtres dans l’URL', () => {
  it('reads the filters and the page from the URL', () => {
    mockList({ total: 200, page: 2, limit: 50 });
    renderPage('/clients?type=intermediaire&search=PULL&page=2&limit=50');

    expect(lastFilters()).toEqual({ type: 'intermediaire', search: 'PULL', page: 2, limit: 50 });
    expect(screen.getByRole('button', { name: /^Intermédiaires :/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Recherche')).toHaveValue('PULL');
  });

  it('uses 10 rows per page by default', () => {
    renderPage();

    expect(lastFilters()).toEqual({ page: 1, limit: 10 });
  });

  it('ignores invalid values coming from a hand-edited URL (the API would answer 400)', () => {
    renderPage('/clients?type=partenaire&page=-3&limit=5000');

    expect(lastFilters()).toEqual({ page: 1, limit: 10 });
  });

  it('leaves the type to the cards: no « Type » list in the filter bar', () => {
    renderPage();

    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Recherche')).toBeInTheDocument();
  });

  it('searches 300 ms after the last keystroke', () => {
    vi.useFakeTimers();
    renderPage();

    fireEvent.change(screen.getByLabelText('Recherche'), { target: { value: 'PULL' } });
    expect(location()).toBe('/clients');

    act(() => vi.advanceTimersByTime(300));
    expect(location()).toBe('/clients?search=PULL');
  });

  it('resets every filter', async () => {
    renderPage('/clients?type=imp_exp&search=PULL&page=2');

    await userEvent.click(screen.getByRole('button', { name: 'Réinitialiser' }));

    expect(location()).toBe('/clients');
  });

  it('changes page through the pagination', async () => {
    mockList({ total: 45 });
    renderPage('/clients?type=imp_exp');

    await userEvent.click(screen.getByRole('button', { name: /suivant/i }));

    expect(location()).toBe('/clients?type=imp_exp&page=2');
  });

  it('goes back to the last page when the current one no longer exists (after a deletion)', () => {
    mockList({ clients: [], total: 40, page: 3 });
    renderPage('/clients?page=3');

    expect(location()).toBe('/clients?page=2');
  });
});

describe('Clients — actions selon les droits', () => {
  it('admin sees create, view, edit and delete', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau client' })).toBeInTheDocument();
    const firstRow = within(table()).getAllByRole('row')[1];
    expect(within(firstRow).getByRole('link', { name: 'Voir PULLMAN TRANSIT' })).toHaveAttribute('href', '/clients/7');
    expect(within(firstRow).getByRole('link', { name: 'Modifier PULLMAN TRANSIT' })).toHaveAttribute('href', '/clients/7/edit');
    expect(within(firstRow).getByRole('button', { name: 'Supprimer PULLMAN TRANSIT' })).toBeInTheDocument();
  });

  it('supervisor can edit but not delete', () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau client' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Modifier/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
  });

  it('viewer (and operator) only read', () => {
    asUser(VIEWER);
    mockList({ clients: [] });
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau client' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Créer un client' })).not.toBeInTheDocument();
  });

  it('viewer sees no edit or delete action', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('link', { name: /^Modifier/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Voir/ }).length).toBeGreaterThan(0);
  });

  it('opens the creation page', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau client' }));

    expect(location()).toBe('/clients/new');
  });
});

describe('Clients — suppression', () => {
  async function openDialog() {
    renderPage();
    const firstRow = within(table()).getAllByRole('row')[1];
    await userEvent.click(within(firstRow).getByRole('button', { name: 'Supprimer PULLMAN TRANSIT' }));
    return screen.getByRole('dialog');
  }

  it('asks for confirmation, naming the client', async () => {
    const dialog = await openDialog();

    expect(dialog).toHaveTextContent('Supprimer ce client ?');
    expect(dialog).toHaveTextContent('PULLMAN TRANSIT');
    expect(dialog).toHaveTextContent('CLI0007');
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
    expect(showToast).toHaveBeenCalledWith('Client « PULLMAN TRANSIT » supprimé.');
  });

  it('keeps the dialog open with the backend message when deletion is refused', async () => {
    deleteMutate.mockImplementation((id, { onError }) =>
      onError(new Error('Impossible de supprimer le client "PULLMAN TRANSIT" : 3 booking(s) associé(s).'))
    );
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('3 booking(s) associé(s)');
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('Clients — formulaires ouverts d’ici : « Annuler » y ramène', () => {
  function renderWithForms(entry) {
    return render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/new" element={<LocationProbe />} />
          <Route path="/clients/:id/edit" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('Nouveau client transmet la liste filtrée comme page de retour', async () => {
    mockList({ total: 50, page: 2 });
    renderWithForms('/clients?type=intermediaire&page=2');

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau client' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/new');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/clients?type=intermediaire&page=2');
  });

  it('Modifier transmet la liste filtrée (retour) et l’origine de la fiche', async () => {
    renderWithForms('/clients?type=intermediaire');

    await userEvent.click(within(table()).getByRole('link', { name: 'Modifier PULLMAN TRANSIT' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/7/edit');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/clients?type=intermediaire');
    expect(screen.getByTestId('from')).toHaveTextContent('/clients?type=intermediaire');
  });
});
