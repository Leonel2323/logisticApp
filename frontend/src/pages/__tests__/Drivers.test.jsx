import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Drivers from '../Drivers';
import { todayInDouala } from '../../utils/date';

// Seuls les hooks de données, l'auth et le toast sont simulés : Table, FilterBar, Pagination,
// StatCard, ConfirmDialog et la fenêtre d'affectation sont rendus pour de vrai.
const h = vi.hoisted(() => ({
  useDriversPage: vi.fn(),
  useDriverStats: vi.fn(),
  useDeleteDriver: vi.fn(),
  useAssignVehicle: vi.fn(),
  useUnassignVehicle: vi.fn(),
  useFreeVehicles: vi.fn(),
  deleteMutate: vi.fn(),
  assignMutate: vi.fn(),
  unassignMutate: vi.fn(),
  refetch: vi.fn(),
  refetchStats: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
vi.mock('../../hooks/useDrivers', () => ({
  useDriversPage: h.useDriversPage,
  useDriverStats: h.useDriverStats,
  useDeleteDriver: h.useDeleteDriver,
  useAssignVehicle: h.useAssignVehicle,
  useUnassignVehicle: h.useUnassignVehicle,
}));
vi.mock('../../hooks/useVehicles', () => ({ useFreeVehicles: h.useFreeVehicles }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const ADMIN = ['drivers:read', 'drivers:create', 'drivers:update', 'drivers:delete', 'drivers:assign'];
const SUPERVISOR = ['drivers:read', 'drivers:create', 'drivers:update', 'drivers:assign'];
const VIEWER = ['drivers:read'];
function asUser(permissions = ADMIN) {
  h.useAuth.mockReturnValue({ user: { id: 1 }, can: (permission) => permissions.includes(permission) });
}

// Dates relatives à aujourd'hui (Douala) : l'état du permis se calcule à l'affichage.
// Jours comptés depuis la date du jour à Douala, comme l'écran : la date UTC a un jour de retard entre 23 h et minuit.
const inDays = (days) => new Date(Date.parse(`${todayInDouala()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const DRIVERS = [
  {
    id: 4,
    first_name: 'Jean',
    last_name: 'Mbarga',
    full_name: 'Jean Mbarga',
    phone: '+237699001122',
    email: 'jean.mbarga@sobro.cm',
    permit_number: 'CM-PL-000001',
    permit_category: 'C',
    permit_expiry: inDays(200),
    status: 'actif',
    vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' },
    missions_count: 3,
    has_movements: true,
  },
  {
    id: 5,
    first_name: 'Awa',
    last_name: 'Ndiaye',
    full_name: 'Awa Ndiaye',
    phone: null,
    email: null,
    permit_number: 'CM-PL-000002',
    permit_category: 'D',
    permit_expiry: inDays(-5),
    status: 'inactif',
    status_reason: 'permis_expire',
    vehicle: null,
    missions_count: 0,
    has_movements: false,
  },
  {
    id: 6,
    first_name: 'Paul',
    last_name: 'Essomba',
    full_name: 'Paul Essomba',
    phone: '+237677001122',
    email: null,
    permit_number: null,
    permit_category: null,
    permit_expiry: null,
    status: 'inactif',
    status_reason: 'conge',
    vehicle: null,
    missions_count: 0,
    has_movements: false,
  },
  {
    id: 8,
    first_name: 'Eric',
    last_name: 'Tchana',
    full_name: 'Eric Tchana',
    phone: '+237655001122',
    email: 'eric@sobro.cm',
    permit_number: 'CM-PL-000008',
    permit_category: 'D',
    permit_expiry: inDays(12),
    status: 'actif',
    vehicle: null,
    missions_count: 0,
    has_movements: false,
  },
];
const STATS = {
  total: 30,
  active: 27,
  inactive: 3,
  by_reason: { conge: 1, suspension: 0, mise_a_pied: 0, indisponibilite: 0, accident: 0, autre: 0, permis_expire: 2 },
  expired_permits: 2,
  expiring_permits: 4,
  with_vehicle: 20,
  without_vehicle: 10,
  expiring_days: 30,
};

function mockList({ drivers = DRIVERS, total = drivers.length, page = 1, limit = 10, ...state } = {}) {
  h.useDriversPage.mockReturnValue({
    data: { drivers, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: h.refetch,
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

function renderPage(path = '/drivers') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/drivers"
          element={
            <>
              <Drivers />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/drivers/new" element={<LocationDisplay />} />
        <Route path="/drivers/:id" element={<LocationDisplay />} />
        <Route path="/drivers/:id/edit" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

// La page rend le tableau (grand écran) et les cartes (mobile) ; jsdom n'applique pas le
// CSS : on cible l'un ou l'autre explicitement.
const table = () => screen.getByRole('table');
const cards = () => screen.getByRole('list', { name: 'Chauffeurs' });
const location = () => screen.getByTestId('location').textContent;
const lastQuery = () => h.useDriversPage.mock.calls.at(-1)[0];
const kpis = () => screen.getByRole('region', { name: 'Indicateurs des chauffeurs' });

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockList();
  h.useDriverStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: h.refetchStats });
  h.useDeleteDriver.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
  h.useAssignVehicle.mockReturnValue({ mutate: h.assignMutate, isPending: false });
  h.useUnassignVehicle.mockReturnValue({ mutate: h.unassignMutate, isPending: false });
  h.useFreeVehicles.mockReturnValue({
    vehicles: [],
    total: 0,
    isLoading: false,
    isError: false,
    searching: false,
    refetch: vi.fn(),
    onSearch: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Drivers — en-tête et indicateurs', () => {
  it('shows the title, the count announced to screen readers and the create button', async () => {
    mockList({ total: 30 });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Chauffeurs' })).toBeInTheDocument();
    expect(screen.getByText('30 chauffeurs').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau chauffeur' }));
    expect(location()).toBe('/drivers/new');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ returnTo: { to: '/drivers', state: null } });
  });

  it('shows the five KPIs of the whole workforce, the drivers out of service by reason', () => {
    renderPage();

    const region = kpis();
    expect(within(region).getByRole('button', { name: 'Total chauffeurs : 30 (20 avec véhicule)' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(region).getByRole('button', { name: 'Actifs : 27 (90 % des chauffeurs)' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(region).getByRole('button', { name: 'Inactifs : 3 (Permis expiré : 2 · Congé : 1)' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(region).getByRole('button', { name: 'Permis expirés : 2 (À renouveler en urgence)' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Expirent sous 30 j : 4 (Chauffeurs actifs)' })).toBeInTheDocument();
  });

  it('says when nobody is out of service', () => {
    h.useDriverStats.mockReturnValue({
      data: { ...STATS, inactive: 0, by_reason: { ...STATS.by_reason, conge: 0, permis_expire: 0 } },
      isLoading: false,
      isError: false,
      refetch: h.refetchStats,
    });
    renderPage();

    expect(within(kpis()).getByRole('button', { name: 'Inactifs : 0 (Tous en service)' })).toBeInTheDocument();
  });

  it('lists the drivers out of service from the KPI', async () => {
    renderPage();

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Inactifs/ }));

    expect(location()).toBe('/drivers?status=inactif');
    expect(lastQuery()).toEqual({ status: 'inactif', page: 1, limit: 10 });
  });

  it('filters by active status from a KPI, and clears it on a second click', async () => {
    renderPage();

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Actifs/ }));
    expect(location()).toBe('/drivers?status=actif');
    expect(lastQuery()).toEqual({ status: 'actif', page: 1, limit: 10 });
    expect(within(kpis()).getByRole('button', { name: /^Actifs/ })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Actifs/ }));
    expect(location()).toBe('/drivers');
  });

  it('lists every expired permit from the KPI: same figure as the card (they are out of service)', async () => {
    renderPage('/drivers?status=actif');

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Permis expirés/ }));

    expect(location()).toBe('/drivers?permit=expired');
    expect(lastQuery()).toEqual({ permit_status: 'expired', page: 1, limit: 10 });
    expect(within(kpis()).getByRole('button', { name: /^Permis expirés/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(kpis()).getByRole('button', { name: /^Actifs/ })).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Permis expirés/ }));
    expect(lastQuery()).toEqual({ page: 1, limit: 10 });
  });

  it('lists the permits expiring soon from the KPI', async () => {
    renderPage();

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Expirent sous 30 j/ }));

    expect(lastQuery()).toEqual({ status: 'actif', permit_status: 'expiring', page: 1, limit: 10 });
  });

  it('resets every filter with the total card', async () => {
    renderPage('/drivers?status=actif&permit=expired&page=2');

    await userEvent.click(within(kpis()).getByRole('button', { name: /^Total chauffeurs/ }));

    expect(location()).toBe('/drivers');
  });

  it('shows a red alert banner when permits are expired, and filters from it', async () => {
    renderPage();

    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent("2 permis expirés : ces chauffeurs sont hors service automatiquement jusqu'au renouvellement de leur permis.");
    await userEvent.click(within(banner).getByRole('button', { name: 'Afficher ces chauffeurs' }));

    expect(lastQuery()).toEqual({ permit_status: 'expired', page: 1, limit: 10 });
    expect(screen.getByRole('button', { name: 'Afficher tous les chauffeurs' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says « 1 permis expiré » in the singular', () => {
    h.useDriverStats.mockReturnValue({ data: { ...STATS, expired_permits: 1 }, isLoading: false, isError: false, refetch: h.refetchStats });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(
      "1 permis expiré : ce chauffeur est hors service automatiquement jusqu'au renouvellement de son permis."
    );
  });

  it('shows no banner when no permit is expired', () => {
    h.useDriverStats.mockReturnValue({ data: { ...STATS, expired_permits: 0 }, isLoading: false, isError: false, refetch: h.refetchStats });
    renderPage();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(within(kpis()).getByRole('button', { name: /Aucun permis échu/ })).toBeInTheDocument();
  });

  it('shows KPI skeletons while loading, and a retry when they fail', async () => {
    h.useDriverStats.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: h.refetchStats });
    const { unmount } = renderPage();
    expect(within(kpis()).getByRole('button', { name: 'Actifs : chargement…' })).toHaveAttribute('aria-busy', 'true');
    unmount();

    h.useDriverStats.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: h.refetchStats });
    renderPage();
    expect(within(kpis()).getByRole('alert')).toHaveTextContent('Indicateurs indisponibles pour le moment.');
    await userEvent.click(within(kpis()).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetchStats).toHaveBeenCalled();
  });

  it('hides the create button from read-only profiles', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau chauffeur' })).not.toBeInTheDocument();
  });
});

describe('Drivers — tableau et cartes', () => {
  it('shows every column of a driver in the table', () => {
    renderPage();

    const headers = within(table()).getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['Chauffeur', 'Téléphone', 'E-mail', 'N° permis', 'Catégorie', 'Expiration', 'Statut', 'Actions']);
    const [, first, second, third] = within(table()).getAllByRole('row');
    expect(first).toHaveTextContent('Jean Mbarga');
    expect(first).toHaveTextContent('TRSRLT0018');
    expect(first).toHaveTextContent('+237 6 99 00 11 22');
    expect(first).toHaveTextContent('jean.mbarga@sobro.cm');
    expect(first).toHaveTextContent('CM-PL-000001');
    expect(first).toHaveTextContent('Catégorie C');
    expect(first).toHaveTextContent('Actif');
    expect(second).toHaveTextContent('Sans véhicule');
    expect(second).toHaveTextContent('Expiré');
    expect(second).toHaveTextContent('Permis expiré');
    expect(third).toHaveTextContent('Non renseigné');
    expect(third).toHaveTextContent('Inactif');
    expect(third).toHaveTextContent('Congé');
  });

  it('colors the expiry badge: green beyond 30 days, orange up to the deadline, red once expired', () => {
    renderPage();

    const [, valid, expired, none, soon] = within(table()).getAllByRole('row');
    expect(within(valid).getByText('Valide').closest('[data-state]')).toHaveAttribute('data-state', 'valid');
    expect(within(expired).getByText('Expiré').closest('[data-state]')).toHaveAttribute('data-state', 'expired');
    expect(none.querySelector('[data-state="none"]')).toHaveTextContent('Non renseigné');
    expect(within(soon).getByText('Dans 12 j').closest('[data-state]')).toHaveAttribute('data-state', 'soon');
  });

  it('never truncates a phone number', () => {
    renderPage();

    const phones = within(table()).getAllByText(/^\+237 6/);
    expect(phones.map((phone) => phone.textContent)).toEqual(['+237 6 99 00 11 22', '+237 6 77 00 11 22', '+237 6 55 00 11 22']);
    phones.forEach((phone) => expect(phone.className).not.toMatch(/truncate/));
  });

  it('links the name to the detail, keeping the list to come back to', async () => {
    renderPage('/drivers?status=actif');

    await userEvent.click(within(table()).getByRole('link', { name: 'Jean Mbarga' }));

    expect(location()).toBe('/drivers/4');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/drivers?status=actif' });
  });

  it('opens the edit form with a way back to this exact list', async () => {
    renderPage('/drivers?permit_category=C');

    await userEvent.click(within(table()).getByRole('link', { name: 'Modifier Jean Mbarga' }));

    expect(location()).toBe('/drivers/4/edit');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/drivers?permit_category=C' });
  });

  it('shows the cards on small screens with the same information and labelled actions', () => {
    renderPage();

    const [first, second] = within(cards()).getAllByRole('article');
    expect(first).toHaveTextContent('Jean Mbarga');
    expect(within(first).getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(within(first).getByRole('link', { name: 'jean.mbarga@sobro.cm' })).toHaveAttribute('href', 'mailto:jean.mbarga@sobro.cm');
    expect(first).toHaveTextContent('CM-PL-000001');
    expect(first).toHaveTextContent('TRSRLT0018');
    expect(within(first).getByRole('link', { name: 'Voir Jean Mbarga' })).toBeInTheDocument();
    expect(within(first).getByRole('button', { name: 'Véhicule de Jean Mbarga' })).toBeInTheDocument();
    // Pas de téléphone ni d'e-mail : une ligne explicite, jamais un lien vide.
    expect(second).toHaveTextContent('Téléphone non renseigné');
    expect(within(second).queryByRole('link', { name: /@/ })).not.toBeInTheDocument();
  });

  it('shows only reading actions to a viewer', () => {
    asUser(VIEWER);
    renderPage();

    expect(within(table()).getByRole('link', { name: 'Voir Jean Mbarga' })).toBeInTheDocument();
    expect(within(table()).queryByRole('link', { name: 'Modifier Jean Mbarga' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Véhicule de Jean Mbarga' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Supprimer Jean Mbarga' })).not.toBeInTheDocument();
  });

  it('lets a supervisor edit and assign, but not delete', () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(within(table()).getByRole('link', { name: 'Modifier Jean Mbarga' })).toBeInTheDocument();
    expect(within(table()).getByRole('button', { name: 'Véhicule de Jean Mbarga' })).toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Supprimer Jean Mbarga' })).not.toBeInTheDocument();
  });

  it('explains why a driver out of service cannot receive a vehicle, in the table, and hides it on the card', async () => {
    renderPage();

    const blocked = within(table()).getByRole('button', { name: 'Véhicule de Paul Essomba' });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    expect(blocked).toHaveAccessibleDescription('Affectation impossible : hors service (Congé)');
    expect(within(table()).getByRole('button', { name: 'Véhicule de Awa Ndiaye' })).toHaveAccessibleDescription(
      'Affectation impossible : hors service (Permis expiré)'
    );
    await userEvent.click(blocked);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const card = within(cards()).getAllByRole('article')[2];
    expect(within(card).queryByRole('button', { name: 'Véhicule de Paul Essomba' })).not.toBeInTheDocument();
  });
});

describe('Drivers — filtres dans l’URL', () => {
  it('offers search, status and category in the filter bar', () => {
    renderPage();

    expect(screen.getByLabelText('Recherche')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Statut')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Tous les statuts',
      'Actif',
      'Inactif',
    ]);
    expect(within(screen.getByLabelText('Catégorie')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Toutes les catégories',
      'Catégorie A',
      'Catégorie B',
      'Catégorie C',
      'Catégorie D',
      'Catégorie E',
    ]);
    expect(within(screen.getByLabelText('Motif')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Tous les motifs',
      'Congé',
      'Suspension',
      'Mise à pied',
      'Indisponibilité temporaire',
      'Accident',
      'Autre motif',
      'Permis expiré',
    ]);
  });

  it('filters by reason through the URL, and cleans an unknown one', () => {
    renderPage('/drivers?status_reason=mise_a_pied');
    expect(lastQuery()).toEqual({ status_reason: 'mise_a_pied', page: 1, limit: 10 });
    expect(screen.getByLabelText('Motif')).toHaveValue('mise_a_pied');
  });

  it('ignores an unknown reason written in the URL', () => {
    renderPage('/drivers?status_reason=vacances');
    expect(lastQuery()).toEqual({ page: 1, limit: 10 });
  });

  it('reads the filters from the URL and sends them to the API', () => {
    mockList({ total: 45, page: 2, limit: 20 });
    renderPage('/drivers?status=inactif&permit_category=D&permit=expiring&search=mbarga&page=2&limit=20');

    expect(lastQuery()).toEqual({
      status: 'inactif',
      permit_category: 'D',
      permit_status: 'expiring',
      search: 'mbarga',
      page: 2,
      limit: 20,
    });
    expect(screen.getByLabelText('Statut')).toHaveValue('inactif');
    expect(screen.getByLabelText('Catégorie')).toHaveValue('D');
  });

  it('cleans a URL edited by hand instead of sending a 400 to the API', () => {
    renderPage(`/drivers?status=perdu&permit_category=Z&permit=jamais&limit=999&page=-3&search=${'x'.repeat(150)}`);

    expect(lastQuery()).toEqual({ search: 'x'.repeat(100), page: 1, limit: 10 });
  });

  it('puts a chosen status and category in the URL and goes back to page 1', async () => {
    mockList({ total: 45, page: 3 });
    renderPage('/drivers?page=3');

    await userEvent.selectOptions(screen.getByLabelText('Statut'), 'actif');
    expect(location()).toBe('/drivers?status=actif');
    await userEvent.selectOptions(screen.getByLabelText('Catégorie'), 'B');

    expect(location()).toBe('/drivers?status=actif&permit_category=B');
    expect(lastQuery()).toEqual({ status: 'actif', permit_category: 'B', page: 1, limit: 10 });
  });

  it('debounces the search (300 ms) and goes back to page 1', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockList({ total: 45, page: 3 });
    renderPage('/drivers?page=3');

    await user.type(screen.getByLabelText('Recherche'), 'mba');
    expect(location()).toBe('/drivers?page=3');
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    expect(location()).toBe('/drivers?search=mba');
  });

  it('goes back to the last page when the current one no longer exists', () => {
    mockList({ total: 12, page: 5, limit: 10 });
    renderPage('/drivers?page=5');

    expect(location()).toBe('/drivers?page=2');
  });

  it('changes the page size from the pagination and goes back to page 1', async () => {
    mockList({ total: 45, page: 2 });
    renderPage('/drivers?page=2');

    await userEvent.selectOptions(screen.getByLabelText('Lignes par page'), '20');

    expect(location()).toBe('/drivers?limit=20');
  });

  it('resets every filter, the hidden permit filter included', async () => {
    renderPage('/drivers?status=actif&permit=expired&search=a');

    await userEvent.click(screen.getAllByRole('button', { name: 'Réinitialiser' })[0]);

    expect(location()).toBe('/drivers');
  });
});

describe('Drivers — états', () => {
  it('shows a skeleton while loading', () => {
    h.useDriversPage.mockReturnValue({ data: undefined, isLoading: true, isFetching: true, isError: false, refetch: h.refetch });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des chauffeurs' })).toBeInTheDocument();
  });

  it('keeps the previous page readable while the next one loads', () => {
    mockList({ isFetching: true });
    renderPage();

    expect(screen.getByTestId('drivers-results')).toHaveAttribute('aria-busy', 'true');
    expect(within(table()).getByText('Jean Mbarga')).toBeInTheDocument();
  });

  it('offers to retry when the list cannot be loaded, without a technical message', async () => {
    h.useDriversPage.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.'),
      refetch: h.refetch,
    });
    renderPage();

    const alert = screen.getAllByRole('alert').find((element) => element.textContent.includes('Impossible de joindre'));
    expect(alert).toBeTruthy();
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('suggests clearing the filters when nothing matches', async () => {
    mockList({ drivers: [] });
    renderPage('/drivers?status=inactif');

    expect(screen.getByText('Aucun chauffeur trouvé')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(location()).toBe('/drivers');
  });

  it('invites to create the first driver when there is none', async () => {
    mockList({ drivers: [] });
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Créer un chauffeur' }));
    expect(location()).toBe('/drivers/new');
  });

  it('only informs a read-only profile when there is none', () => {
    asUser(VIEWER);
    mockList({ drivers: [] });
    renderPage();

    expect(screen.getByText("Aucun chauffeur n'est encore enregistré.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Créer un chauffeur' })).not.toBeInTheDocument();
  });
});

describe('Drivers — suppression', () => {
  it('says before trying why a driver with a vehicle or a history cannot be deleted', async () => {
    renderPage();

    const withVehicle = within(table()).getByRole('button', { name: 'Supprimer Jean Mbarga' });
    expect(withVehicle).toHaveAttribute('aria-disabled', 'true');
    expect(withVehicle).toHaveAccessibleDescription('Suppression impossible : conduit un véhicule');
    await userEvent.click(withVehicle);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Cartes (mobile) : la suppression impossible n'est pas proposée ; les autres la gardent.
    const [firstCard, secondCard] = within(cards()).getAllByRole('article');
    expect(within(firstCard).queryByRole('button', { name: 'Supprimer Jean Mbarga' })).not.toBeInTheDocument();
    expect(within(secondCard).getByRole('button', { name: 'Supprimer Awa Ndiaye' })).toBeInTheDocument();
  });

  it('explains a driver kept for his history', () => {
    mockList({ drivers: [{ ...DRIVERS[1], has_movements: true }] });
    renderPage();

    expect(within(table()).getByRole('button', { name: 'Supprimer Awa Ndiaye' })).toHaveAccessibleDescription(
      'Suppression impossible : historique de missions'
    );
  });

  it('confirms (focus on « Annuler »), deletes and confirms with a toast', async () => {
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Supprimer Awa Ndiaye' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce chauffeur ?' });
    expect(dialog).toHaveTextContent('« Awa Ndiaye » sera retiré de la liste');
    expect(dialog).toHaveTextContent('CM-PL-000002 pourra être réutilisé');
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.deleteMutate).toHaveBeenCalledWith(5, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Chauffeur « Awa Ndiaye » supprimé.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open and shows the server refusal', async () => {
    h.deleteMutate.mockImplementation((_id, { onError }) => onError(new Error('Impossible de supprimer Awa Ndiaye : il figure dans 2 mouvement(s) de conteneur.')));
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Supprimer Awa Ndiaye' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Impossible de supprimer Awa Ndiaye');
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it('cancels without deleting', async () => {
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Supprimer Awa Ndiaye' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));

    expect(h.deleteMutate).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Drivers — affectation d’un véhicule', () => {
  it('opens the assignment dialog of the driver, offering the free vehicles', async () => {
    h.useFreeVehicles.mockReturnValue({
      vehicles: [{ id: 9, plate_number: 'CMSRNO0006', type: 'PORTEUR', status: 'disponible', brand: null, model: null }],
      total: 1,
      isLoading: false,
      isError: false,
      searching: false,
      refetch: vi.fn(),
      onSearch: vi.fn(),
    });
    renderPage();

    // Chauffeur en service, sans véhicule, permis D : un camion porteur lui est proposé.
    await userEvent.click(within(table()).getByRole('button', { name: 'Véhicule de Eric Tchana' }));

    const dialog = screen.getByRole('dialog', { name: 'Véhicule de Eric Tchana' });
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /CMSRNO0006/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Affecter' }));

    expect(h.assignMutate).toHaveBeenCalledWith({ id: 8, vehicleId: 9, reason: undefined }, expect.any(Object));
  });

  it('offers to remove the vehicle of a driver who has one', async () => {
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Véhicule de Jean Mbarga' }));

    const dialog = screen.getByRole('dialog', { name: 'Véhicule de Jean Mbarga' });
    expect(dialog).toHaveTextContent('TRSRLT0018');
    expect(within(dialog).getByRole('button', { name: 'Retirer le véhicule' })).toBeInTheDocument();
  });
});
