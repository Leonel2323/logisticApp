import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Vehicles from '../Vehicles';

// Seuls les hooks de données, l'auth et le toast sont simulés : Table, FilterBar, Pagination,
// StatCard, StatusBadge, ConfirmDialog et la fenêtre d'affectation sont rendus pour de vrai.
const h = vi.hoisted(() => ({
  useVehicles: vi.fn(),
  useVehicleStats: vi.fn(),
  useDeleteVehicle: vi.fn(),
  useAssignDriver: vi.fn(),
  useUnassignDriver: vi.fn(),
  useDrivers: vi.fn(),
  deleteMutate: vi.fn(),
  assignMutate: vi.fn(),
  refetch: vi.fn(),
  refetchStats: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
vi.mock('../../hooks/useVehicles', () => ({
  useVehicles: h.useVehicles,
  useVehicleStats: h.useVehicleStats,
  useDeleteVehicle: h.useDeleteVehicle,
  useAssignDriver: h.useAssignDriver,
  useUnassignDriver: h.useUnassignDriver,
}));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const ADMIN = ['vehicles:read', 'vehicles:create', 'vehicles:update', 'vehicles:delete', 'vehicles:assign'];
const SUPERVISOR = ['vehicles:read', 'vehicles:create', 'vehicles:update', 'vehicles:assign'];
const VIEWER = ['vehicles:read'];
function asUser(permissions = ADMIN) {
  h.useAuth.mockReturnValue({ user: { id: 1 }, can: (permission) => permissions.includes(permission) });
}

const VEHICLES = [
  {
    id: 7,
    plate_number: 'TRSRLT0018',
    trailer_plate_number: 'SRCE0122',
    type: 'TRACTEUR_SEMI',
    status: 'disponible',
    brand: 'Mercedes',
    model: 'Actros',
    year: 2019,
    mileage: 250000,
    driver_id: 12,
    driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
    missions_count: 3,
    has_movements: true,
    has_fuel_transactions: false,
  },
  {
    id: 8,
    plate_number: 'RMSRNO0006',
    type: 'REMORQUE',
    status: 'maintenance',
    brand: null,
    model: null,
    year: null,
    mileage: null,
    driver_id: null,
    driver: null,
    missions_count: 0,
    has_movements: false,
    has_fuel_transactions: false,
  },
];
const STATS = { total: 37, available: 22, in_mission: 7, in_maintenance: 8, with_driver: 20, without_driver: 17 };
const DRIVERS = [
  { id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122', vehicle_id: 7, vehicle_plate: 'TRSRLT0018' },
  { id: 13, first_name: 'Awa', last_name: 'Ndiaye', phone: null, vehicle_id: null, vehicle_plate: null },
];

function mockList({ vehicles = VEHICLES, total = vehicles.length, page = 1, limit = 10, ...state } = {}) {
  h.useVehicles.mockReturnValue({
    data: { vehicles, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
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

function renderPage(path = '/vehicles') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/vehicles"
          element={
            <>
              <Vehicles />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/vehicles/new" element={<LocationDisplay />} />
        <Route path="/vehicles/:id" element={<LocationDisplay />} />
        <Route path="/vehicles/:id/edit" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

// La page rend le tableau (grand écran) et les cartes (mobile) ; jsdom n'applique pas le
// CSS : on cible l'un ou l'autre explicitement.
const table = () => screen.getByRole('table');
const cards = () => screen.getByRole('list', { name: 'Véhicules' });
const location = () => screen.getByTestId('location').textContent;
const lastQuery = () => h.useVehicles.mock.calls.at(-1)[0];
const kpis = () => screen.getByRole('region', { name: 'Indicateurs de la flotte' });

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockList();
  h.useVehicleStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: h.refetchStats });
  h.useDrivers.mockReturnValue({ data: DRIVERS, isLoading: false, isError: false, refetch: vi.fn() });
  h.useDeleteVehicle.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
  h.useAssignDriver.mockReturnValue({ mutate: h.assignMutate, isPending: false });
  h.useUnassignDriver.mockReturnValue({ mutate: vi.fn(), isPending: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Vehicles — en-tête et indicateurs', () => {
  it('shows the title, the count announced to screen readers and the create button', async () => {
    mockList({ total: 37 });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Véhicules' })).toBeInTheDocument();
    expect(screen.getByText('37 véhicules').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau véhicule' }));
    expect(location()).toBe('/vehicles/new');
  });

  it('shows the four KPIs of the whole fleet with their share', () => {
    renderPage();

    const region = kpis();
    expect(within(region).getByRole('button', { name: 'Total véhicules : 37 (20 avec chauffeur)' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(region).getByRole('button', { name: 'Disponibles : 22 (59 % de la flotte)' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(region).getByRole('button', { name: 'En mission : 7 (19 % de la flotte)' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'En maintenance : 8 (22 % de la flotte)' })).toBeInTheDocument();
  });

  it('filters by status from a KPI, and clears the filter on a second click', async () => {
    renderPage();

    await userEvent.click(within(kpis()).getByRole('button', { name: /En mission/ }));
    expect(location()).toBe('/vehicles?status=en_mission');
    expect(lastQuery()).toEqual({ status: 'en_mission', page: 1, limit: 10 });
    expect(within(kpis()).getByRole('button', { name: /En mission/ })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(kpis()).getByRole('button', { name: /En mission/ }));
    expect(location()).toBe('/vehicles');
  });

  it('shows KPI skeletons while loading, and a retry when they fail', async () => {
    h.useVehicleStats.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: h.refetchStats });
    const { unmount } = renderPage();
    expect(within(kpis()).getByRole('button', { name: 'Disponibles : chargement…' })).toHaveAttribute('aria-busy', 'true');
    unmount();

    h.useVehicleStats.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: h.refetchStats });
    renderPage();
    expect(within(kpis()).getByRole('alert')).toHaveTextContent('Indicateurs indisponibles pour le moment.');
    await userEvent.click(within(kpis()).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetchStats).toHaveBeenCalled();
  });

  it('hides the create button from read-only profiles', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau véhicule' })).not.toBeInTheDocument();
  });
});

describe('Vehicles — tableau et cartes', () => {
  it('shows every column of a vehicle in the table', () => {
    renderPage();

    const headers = within(table()).getAllByRole('columnheader').map((cell) => cell.textContent);
    // Marque, modèle, année et kilométrage : sous la plaque quand ils sont connus (pas une colonne souvent vide).
    expect(headers).toEqual(['Immatriculation', 'Type', 'Chauffeur', 'Statut', 'Actions']);
    const [, first, second] = within(table()).getAllByRole('row');
    expect(first).toHaveTextContent('TRSRLT0018');
    expect(first).toHaveTextContent('3 missions');
    expect(first).toHaveTextContent('Tracteur + semi-remorque');
    expect(first).toHaveTextContent('Semi-remorque SRCE0122');
    expect(second).toHaveTextContent('Remorque (ancien type)');
    expect(first).toHaveTextContent('Mercedes Actros');
    expect(first).toHaveTextContent(/2019 · 250\s000\skm/);
    expect(first).toHaveTextContent('Jean Mbarga');
    expect(first).toHaveTextContent('+237 6 99 00 11 22');
    expect(first).toHaveTextContent('Disponible');
    expect(second).not.toHaveTextContent('Non renseignés');
    expect(second).not.toHaveTextContent('·');
    expect(second).toHaveTextContent('Sans chauffeur');
    expect(second).toHaveTextContent('Aucune mission');
    expect(second).toHaveTextContent('En maintenance');
  });

  it('links the plate to the detail, keeping the list to come back to', async () => {
    renderPage('/vehicles?status=disponible');

    await userEvent.click(within(table()).getByRole('link', { name: 'TRSRLT0018' }));

    expect(location()).toBe('/vehicles/7');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/vehicles?status=disponible' });
  });

  it('opens the edit form with a way back to this exact list', async () => {
    renderPage('/vehicles?type=PORTEUR');

    await userEvent.click(within(table()).getByRole('link', { name: 'Modifier TRSRLT0018' }));

    expect(location()).toBe('/vehicles/7/edit');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/vehicles?type=PORTEUR' });
  });

  it('shows the cards on small screens with the same information and labelled actions', () => {
    renderPage();

    const [first, second] = within(cards()).getAllByRole('article');
    expect(first).toHaveTextContent('TRSRLT0018');
    expect(first).toHaveTextContent('Mercedes Actros');
    expect(first).toHaveTextContent(/250\s000\skm · mise en circulation 2019/);
    expect(within(first).getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(within(first).getByRole('link', { name: 'Voir TRSRLT0018' })).toBeInTheDocument();
    expect(within(first).getByRole('button', { name: 'Chauffeur de TRSRLT0018' })).toBeInTheDocument();
    // Rien à dire sur la marque, le kilométrage ou l'année : aucune ligne vide « non renseigné ».
    expect(second).not.toHaveTextContent('renseign');
    expect(second).toHaveTextContent('Sans chauffeur');
    expect(second).toHaveTextContent('Aucune mission');
  });

  it('shows only reading actions to a viewer', () => {
    asUser(VIEWER);
    renderPage();

    expect(within(table()).getByRole('link', { name: 'Voir TRSRLT0018' })).toBeInTheDocument();
    expect(within(table()).queryByRole('link', { name: 'Modifier TRSRLT0018' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Chauffeur de TRSRLT0018' })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Supprimer TRSRLT0018' })).not.toBeInTheDocument();
  });

  it('lets a supervisor edit and assign, but not delete', () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(within(table()).getByRole('link', { name: 'Modifier TRSRLT0018' })).toBeInTheDocument();
    expect(within(table()).getByRole('button', { name: 'Chauffeur de TRSRLT0018' })).toBeInTheDocument();
    expect(within(table()).queryByRole('button', { name: 'Supprimer TRSRLT0018' })).not.toBeInTheDocument();
  });
});

describe('Vehicles — filtres dans l’URL', () => {
  it('has no status field in the filter bar: the KPI cards are the status filter', () => {
    renderPage('/vehicles?status=maintenance');

    expect(screen.queryByLabelText('Statut')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Type')).toBeInTheDocument();
    expect(within(kpis()).getByRole('button', { name: /En maintenance/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reads the filters from the URL and sends them to the API', () => {
    mockList({ total: 45, page: 2, limit: 20 });
    renderPage('/vehicles?type=REMORQUE&status=maintenance&driver_id=12&affectation=avec&search=lt-00&page=2&limit=20');

    expect(lastQuery()).toEqual({ type: 'REMORQUE', status: 'maintenance', driver_id: '12', has_driver: true, search: 'lt-00', page: 2, limit: 20 });
    expect(screen.getByRole('combobox', { name: 'Chauffeur' })).toHaveValue('Jean Mbarga');
  });

  it('cleans a URL edited by hand instead of sending a 400 to the API', () => {
    renderPage(`/vehicles?type=MOTO&status=perdu&driver_id=abc&affectation=peut-etre&limit=999&page=-3&search=${'x'.repeat(150)}`);

    expect(lastQuery()).toEqual({ search: 'x'.repeat(100), page: 1, limit: 10 });
  });

  it('turns « Sans chauffeur » into has_driver=false', async () => {
    renderPage();

    await userEvent.selectOptions(screen.getByLabelText('Affectation'), 'sans');

    expect(location()).toBe('/vehicles?affectation=sans');
    expect(lastQuery()).toEqual({ has_driver: false, page: 1, limit: 10 });
  });

  it('filters by driver with a searchable list naming the vehicle of each driver', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('combobox', { name: 'Chauffeur' }));
    expect(screen.getByRole('option', { name: /Jean Mbarga.*Conduit TRSRLT0018/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: /Awa Ndiaye.*Sans véhicule/ }));

    expect(location()).toBe('/vehicles?driver_id=13');
  });

  it('debounces the search (300 ms) and goes back to page 1', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockList({ total: 45, page: 3 });
    renderPage('/vehicles?page=3');

    await user.type(screen.getByLabelText('Recherche'), 'mer');
    expect(location()).toBe('/vehicles?page=3');
    await act(async () => {
      vi.advanceTimersByTime(300);
    });

    expect(location()).toBe('/vehicles?search=mer');
  });

  it('goes back to the last page when the current one no longer exists', () => {
    mockList({ total: 12, page: 5, limit: 10 });
    renderPage('/vehicles?page=5');

    expect(location()).toBe('/vehicles?page=2');
  });

  it('changes the page size from the pagination and goes back to page 1', async () => {
    mockList({ total: 45, page: 2 });
    renderPage('/vehicles?page=2');

    await userEvent.selectOptions(screen.getByLabelText('Lignes par page'), '20');

    expect(location()).toBe('/vehicles?limit=20');
  });
});

describe('Vehicles — états', () => {
  it('shows a skeleton while loading', () => {
    mockList({ isLoading: true, data: undefined });
    h.useVehicles.mockReturnValue({ data: undefined, isLoading: true, isFetching: true, isError: false, refetch: h.refetch });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des véhicules' })).toBeInTheDocument();
  });

  it('keeps the previous page readable while the next one loads', () => {
    mockList({ isFetching: true });
    renderPage();

    expect(screen.getByTestId('vehicles-results')).toHaveAttribute('aria-busy', 'true');
    expect(within(table()).getByText('TRSRLT0018')).toBeInTheDocument();
  });

  it('offers to retry when the list cannot be loaded, without a technical message', async () => {
    h.useVehicles.mockReturnValue({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.'),
      refetch: h.refetch,
    });
    renderPage();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Impossible de joindre le serveur.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('suggests clearing the filters when nothing matches', async () => {
    mockList({ vehicles: [] });
    renderPage('/vehicles?status=en_mission');

    expect(screen.getByText('Aucun véhicule trouvé')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(location()).toBe('/vehicles');
  });

  it('invites to create the first vehicle when the fleet is empty', async () => {
    mockList({ vehicles: [] });
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Créer un véhicule' }));
    expect(location()).toBe('/vehicles/new');
  });
});

describe('Vehicles — suppression', () => {
  it('says before trying why a vehicle with history cannot be deleted', async () => {
    renderPage();

    const blocked = within(table()).getByRole('button', { name: 'Supprimer TRSRLT0018' });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    expect(blocked).toHaveAccessibleDescription('Suppression impossible : historique de missions');
    await userEvent.click(blocked);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Cartes (mobile) : la suppression impossible n'est pas proposée ; les autres la gardent.
    const [firstCard, secondCard] = within(cards()).getAllByRole('article');
    expect(within(firstCard).queryByRole('button', { name: 'Supprimer TRSRLT0018' })).not.toBeInTheDocument();
    expect(within(secondCard).getByRole('button', { name: 'Supprimer RMSRNO0006' })).toBeInTheDocument();
  });

  it('confirms (focus on « Annuler »), deletes and confirms with a toast', async () => {
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Supprimer RMSRNO0006' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce véhicule ?' });
    expect(dialog).toHaveAccessibleDescription('Le véhicule « RMSRNO0006 » (Remorque, ancien type) sera retiré de la flotte. Sa plaque pourra être réutilisée.');
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.deleteMutate).toHaveBeenCalledWith(8, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Véhicule « RMSRNO0006 » supprimé.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the server refusal', async () => {
    h.deleteMutate.mockImplementation((_id, { onError }) => onError(new Error('Ce véhicule est en mission.')));
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Supprimer RMSRNO0006' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Ce véhicule est en mission.');
  });
});

describe('Vehicles — affectation', () => {
  it('opens the driver dialog from a row, already showing the current driver', async () => {
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Chauffeur de TRSRLT0018' }));

    const dialog = screen.getByRole('dialog', { name: 'Chauffeur du véhicule TRSRLT0018' });
    expect(within(dialog).getByText('Jean Mbarga')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remplacer le chauffeur' })).toBeInTheDocument();
  });

  it('closes the dialog after a successful assignment', async () => {
    h.assignMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(within(table()).getByRole('button', { name: 'Chauffeur de RMSRNO0006' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox'));
    await userEvent.click(screen.getByRole('option', { name: /Awa Ndiaye/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Affecter' }));

    expect(h.assignMutate).toHaveBeenCalledWith({ id: 8, driverId: '13', reason: undefined }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Awa Ndiaye affecté au véhicule RMSRNO0006.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Vehicles — anciennes remorques', () => {
  it('signals the former trailers to attach and filters them in one click', async () => {
    h.useVehicleStats.mockReturnValue({ data: { ...STATS, by_type: { TRACTEUR_SEMI: 22, PORTEUR: 7, REMORQUE: 8 } }, isLoading: false, isError: false, refetch: h.refetchStats });
    renderPage();

    expect(screen.getByText(/8 remorques de l’ancien type sont à rattacher/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Les afficher' }));

    expect(location()).toBe('/vehicles?type=REMORQUE');
    expect(screen.queryByRole('button', { name: 'Les afficher' })).not.toBeInTheDocument();
  });

  it('says nothing once every trailer is attached', () => {
    h.useVehicleStats.mockReturnValue({ data: { ...STATS, by_type: { TRACTEUR_SEMI: 30, PORTEUR: 7 } }, isLoading: false, isError: false, refetch: h.refetchStats });
    renderPage();

    expect(screen.queryByText(/ancien type sont à rattacher/)).not.toBeInTheDocument();
  });
});
