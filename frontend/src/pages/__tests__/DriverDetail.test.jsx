import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DriverDetail from '../DriverDetail';
import { todayInDouala } from '../../utils/date';
import LocationProbe from '../../test/LocationProbe';

const h = vi.hoisted(() => ({
  useDriver: vi.fn(),
  useDriverMissions: vi.fn(),
  useDeleteDriver: vi.fn(),
  useAssignVehicle: vi.fn(),
  useUnassignVehicle: vi.fn(),
  useDeactivateDriver: vi.fn(),
  useReactivateDriver: vi.fn(),
  useFreeVehicles: vi.fn(),
  deleteMutate: vi.fn(),
  unassignMutate: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrivers', () => ({
  useDriver: h.useDriver,
  useDriverMissions: h.useDriverMissions,
  useDeleteDriver: h.useDeleteDriver,
  useAssignVehicle: h.useAssignVehicle,
  useUnassignVehicle: h.useUnassignVehicle,
  useDeactivateDriver: h.useDeactivateDriver,
  useReactivateDriver: h.useReactivateDriver,
}));
vi.mock('../../hooks/useVehicles', () => ({ useFreeVehicles: h.useFreeVehicles }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const ADMIN = ['drivers:read', 'drivers:create', 'drivers:update', 'drivers:delete', 'drivers:assign'];
const VIEWER = ['drivers:read'];
const asUser = (permissions = ADMIN) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

// Jours comptés depuis la date du jour à Douala, comme l'écran : la date UTC a un jour de retard entre 23 h et minuit.
const inDays = (days) => new Date(Date.parse(`${todayInDouala()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const DRIVER = {
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  full_name: 'Jean Mbarga',
  phone: '+237699001122',
  email: 'jean@sobro.cm',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: inDays(300),
  status: 'actif',
  created_at: '2026-02-01T08:00:00.000Z',
  vehicle: null,
  missions_count: 1,
  last_mission_at: '2026-10-01T08:00:00.000Z',
  has_movements: true,
  recent_missions: [],
};

const MISSIONS = [
  {
    id: 40,
    movement_type: 'IN',
    movement_datetime: '2026-10-01T08:00:00.000Z',
    is_cancelled: false,
    cancelled_at: null,
    cancel_reason: null,
    container: { id: 5, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN' },
    booking: { id: 3, booking_number: 'ZU1400003', is_deleted: false },
    client: { id: 9, name: 'TRANSIT SARL' },
    vehicle: { id: 7, plate_number: 'TRSRLT0018' },
    recorded_by: 'Awa Ndiaye',
  },
  {
    id: 41,
    movement_type: 'IN',
    movement_datetime: '2026-09-01T08:00:00.000Z',
    is_cancelled: true,
    cancelled_at: '2026-09-02T08:00:00.000Z',
    cancel_reason: 'Mauvais conteneur',
    container: { id: 6, container_number: 'MAEU7654321', type: '20FT', state: 'VIDE' },
    booking: null,
    client: null,
    vehicle: null,
    recorded_by: null,
  },
];

function mockDriver(driver = DRIVER, state = {}) {
  h.useDriver.mockReturnValue({ data: driver, isLoading: false, isError: false, error: null, refetch: h.refetch, ...state });
}
function mockMissions(missions = MISSIONS, { total = missions.length, page = 1 } = {}) {
  h.useDriverMissions.mockReturnValue({
    data: { missions, pagination: { page, limit: 10, total, totalPages: Math.ceil(total / 10) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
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

function renderPage(path = '/drivers/4', state = { from: '/drivers?status=actif' }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
      <Routes>
        <Route
          path="/drivers/:id"
          element={
            <>
              <DriverDetail />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/drivers" element={<LocationDisplay />} />
        <Route path="/drivers/:id/edit" element={<LocationDisplay />} />
        <Route path="/containers/:id" element={<LocationDisplay />} />
        <Route path="/vehicles/:id" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockDriver();
  mockMissions();
  h.useDeleteDriver.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
  h.useAssignVehicle.mockReturnValue({ mutate: vi.fn(), isPending: false });
  h.useUnassignVehicle.mockReturnValue({ mutate: h.unassignMutate, isPending: false });
  h.useDeactivateDriver.mockReturnValue({ mutate: vi.fn(), isPending: false });
  h.useReactivateDriver.mockReturnValue({ mutate: vi.fn(), isPending: false });
  h.useFreeVehicles.mockReturnValue({ vehicles: [], total: 0, isLoading: false, isError: false, searching: false, refetch: vi.fn(), onSearch: vi.fn() });
});

describe('DriverDetail — en-tête', () => {
  it('shows the name, the badges, the breadcrumb and the registration date', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Jean Mbarga' })).toBeInTheDocument();
    expect(screen.getByText('Actif')).toBeInTheDocument();
    expect(screen.getAllByText('Valide').length).toBeGreaterThan(0);
    expect(screen.getByText(/Enregistré le 1 février 2026/)).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(breadcrumb).getByRole('link', { name: 'Chauffeurs' })).toHaveAttribute('href', '/drivers?status=actif');
    expect(within(breadcrumb).getByText('Jean Mbarga')).toHaveAttribute('aria-current', 'page');
  });

  it('goes back to the list as it was left (filters included)', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(location()).toBe('/drivers?status=actif');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toBeNull();
  });

  it('opens the edit form with the way back to this very page', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(location()).toBe('/drivers/4/edit');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({
      from: '/drivers?status=actif',
      returnTo: { to: '/drivers/4' },
    });
  });
});

describe('DriverDetail — informations', () => {
  it('shows the contact, the permit and the missions summary, phone untruncated', () => {
    renderPage();

    const info = screen.getByRole('complementary', { name: 'Informations' });
    expect(within(info).getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(within(info).getByRole('link', { name: 'jean@sobro.cm' })).toHaveAttribute('href', 'mailto:jean@sobro.cm');
    expect(info).toHaveTextContent('CM-PL-000001');
    expect(info).toHaveTextContent('Catégorie C');
    expect(info).toHaveTextContent(/Valide jusqu'au/);
    expect(info).toHaveTextContent('1 mission');
    expect(within(info).getByRole('button', { name: 'Copier le numéro de permis CM-PL-000001' })).toBeInTheDocument();
  });

  it('says what is missing instead of leaving empty lines', () => {
    mockDriver({ ...DRIVER, phone: null, email: null, permit_number: null, permit_category: null, permit_expiry: null, missions_count: 0, last_mission_at: null });
    renderPage();

    const info = screen.getByRole('complementary', { name: 'Informations' });
    expect(within(info).getAllByText('Non renseigné')).toHaveLength(3);
    expect(info).toHaveTextContent('Non renseignée');
    expect(info).toHaveTextContent('Aucune mission');
  });
});

describe('DriverDetail — alerte de permis', () => {
  it('shows no banner for a valid permit', () => {
    renderPage();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that an expired permit puts the driver out of service automatically, and leads to its renewal', async () => {
    mockDriver({ ...DRIVER, permit_expiry: inDays(-4), permit_status: 'expired', status: 'inactif', status_reason: 'permis_expire', status_auto: true });
    renderPage();

    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent('Hors service : permis expiré');
    expect(banner).toHaveTextContent(/Expiré depuis le/);
    expect(banner).toHaveTextContent('Il sera remis en service dès que le permis renouvelé sera enregistré.');
    expect(banner.className).toMatch(/red/);
    await userEvent.click(within(banner).getByRole('link', { name: 'Renouveler le permis' }));
    expect(location()).toBe('/drivers/4/edit');
  });

  it('tells a driver stopped for another reason that the permit must be renewed before resuming', () => {
    mockDriver({ ...DRIVER, status: 'inactif', status_reason: 'conge', permit_expiry: inDays(-4), permit_status: 'expired' });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Le permis devra être renouvelé avant sa reprise.');
  });

  it('shows an orange banner when the permit expires within 30 days', () => {
    mockDriver({ ...DRIVER, permit_expiry: inDays(10) });
    renderPage();

    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent('dans 10 jours');
    expect(banner).toHaveTextContent('faire renouveler ce permis');
    expect(banner.className).toMatch(/amber/);
  });
});

describe('DriverDetail — véhicule', () => {
  it('invites to assign a vehicle to a driver who has none', async () => {
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    expect(section).toHaveTextContent('Aucun véhicule affecté');
    await userEvent.click(within(section).getByRole('button', { name: 'Affecter un véhicule' }));

    expect(screen.getByRole('dialog', { name: 'Véhicule de Jean Mbarga' })).toBeInTheDocument();
  });

  it('names the vehicle of the driver, linking to it, and offers to remove it', async () => {
    mockDriver({ ...DRIVER, vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } });
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    await userEvent.click(within(section).getByRole('link', { name: 'TRSRLT0018' }));
    expect(location()).toBe('/vehicles/7');
  });

  it('explains that a vehicle on a mission cannot be removed', () => {
    mockDriver({ ...DRIVER, vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'en_mission' } });
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    expect(section).toHaveTextContent('Le véhicule TRSRLT0018 est en mission');
    expect(within(section).getByRole('button', { name: 'Voir' })).toBeInTheDocument();
  });

  it('explains why a driver out of service gets no vehicle, without a button', () => {
    mockDriver({ ...DRIVER, status: 'inactif', status_reason: 'suspension' });
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    expect(section).toHaveTextContent('Ce chauffeur est hors service (Suspension) : remettez-le en service avant de lui affecter un véhicule.');
    expect(within(section).queryByRole('button', { name: 'Affecter un véhicule' })).not.toBeInTheDocument();
  });

  it('warns when the permit does not allow the vehicle the driver drives: its exits are refused', () => {
    mockDriver({ ...DRIVER, permit_category: 'C', vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } });
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    expect(section).toHaveTextContent('Permis non conforme');
    expect(section).toHaveTextContent('Permis de catégorie C : un tracteur + semi-remorque exige la catégorie E.');
    expect(section).toHaveTextContent('Les sorties avec ce véhicule seront refusées');
  });

  it('only tells a viewer who can assign', () => {
    asUser(VIEWER);
    renderPage();

    const section = screen.getByRole('region', { name: 'Véhicule' });
    expect(section).toHaveTextContent('Un administrateur ou un superviseur peut en affecter un.');
    expect(screen.queryByRole('button', { name: 'Véhicule' })).not.toBeInTheDocument();
  });
});

describe('DriverDetail — hors service', () => {
  const STOPPED = {
    ...DRIVER,
    status: 'inactif',
    status_reason: 'accident',
    status_note: 'Accrochage au parc',
    status_until: '2099-01-15',
    status_changed_at: '2026-10-10T08:00:00.000Z',
    status_changed_by_name: 'Bruno Sup',
  };

  it('offers a manager to put a driver in service out of service', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Hors service' }));

    expect(screen.getByRole('dialog', { name: 'Mettre Jean Mbarga hors service' })).toBeInTheDocument();
  });

  it('shows the reason, its details, since when, by whom and the expected return, with the badge', () => {
    mockDriver(STOPPED);
    renderPage();

    expect(screen.getByText('Inactif')).toBeInTheDocument();
    const panel = screen.getByRole('region', { name: 'Hors service : Accident' });
    expect(panel).toHaveTextContent('Accrochage au parc');
    expect(panel).toHaveTextContent(/Depuis le 10\/10\/2026 .* par Bruno Sup/);
    expect(panel).toHaveTextContent('Retour prévu le 15/01/2099');
  });

  it('flags an expected return that has passed', () => {
    mockDriver({ ...STOPPED, status_until: '2020-01-15' });
    renderPage();

    expect(screen.getByRole('region', { name: 'Hors service : Accident' })).toHaveTextContent('Retour prévu le 15/01/2020 (dépassé)');
  });

  it('puts the driver back in service, or changes the stop, from the panel', async () => {
    mockDriver(STOPPED);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Hors service' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remettre en service' }));
    expect(screen.getByRole('dialog', { name: 'Remettre Jean Mbarga en service' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    await userEvent.click(screen.getByRole('button', { name: "Modifier l'arrêt" }));
    expect(screen.getByRole('dialog', { name: "Modifier l'arrêt de Jean Mbarga" })).toBeInTheDocument();
  });

  it('does not offer to put back in service a driver stopped by his expired permit', () => {
    mockDriver({ ...DRIVER, permit_expiry: inDays(-4), permit_status: 'expired', status: 'inactif', status_reason: 'permis_expire', status_auto: true });
    renderPage();

    expect(screen.queryByRole('button', { name: 'Remettre en service' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hors service' })).not.toBeInTheDocument();
  });

  it('shows the stop to a viewer, without any action', () => {
    asUser(VIEWER);
    mockDriver(STOPPED);
    renderPage();

    expect(screen.getByRole('region', { name: 'Hors service : Accident' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remettre en service' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Modifier l'arrêt" })).not.toBeInTheDocument();
  });
});

describe('DriverDetail — historique des missions', () => {
  it('lists the missions with the vehicle of each, and the cancelled ones marked', async () => {
    renderPage();

    const history = screen.getByRole('region', { name: 'Historique des missions' });
    expect(history).toHaveTextContent('2 mouvements');
    const [first, second] = within(history).getAllByRole('listitem');
    expect(first).toHaveTextContent('MSCU1234567');
    expect(first).toHaveTextContent('TRANSIT SARL');
    expect(within(first).getByRole('link', { name: /TRSRLT0018/ })).toHaveAttribute('href', '/vehicles/7');
    expect(first).toHaveTextContent('par Awa Ndiaye');
    expect(first).not.toHaveTextContent('Chauffeur :');
    expect(second).toHaveTextContent('Annulée');
    expect(second).toHaveTextContent('« Mauvais conteneur »');
    expect(second).toHaveTextContent('Auteur non enregistré');
    await userEvent.click(within(first).getByRole('link', { name: 'MSCU1234567' }));
    expect(location()).toBe('/containers/5');
  });

  it('says a driver has no mission yet', () => {
    mockMissions([]);
    renderPage();

    const history = screen.getByRole('region', { name: 'Historique des missions' });
    expect(history).toHaveTextContent('Aucun mouvement');
    expect(history).toHaveTextContent('Une mission est enregistrée quand un conteneur est traité avec ce chauffeur.');
  });

  it('paginates the history through the URL', async () => {
    mockMissions(MISSIONS, { total: 25 });
    renderPage();

    await userEvent.click(within(screen.getByRole('region', { name: 'Historique des missions' })).getByRole('button', { name: /suivante/i }));

    expect(location()).toBe('/drivers/4?page=2');
    expect(h.useDriverMissions).toHaveBeenLastCalledWith('4', { page: 2, limit: 10 });
  });

  it('offers to retry when the history cannot be loaded', async () => {
    const refetch = vi.fn();
    h.useDriverMissions.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, isError: true, refetch });
    renderPage();

    await userEvent.click(within(screen.getByRole('region', { name: 'Historique des missions' })).getByRole('button', { name: 'Réessayer' }));

    expect(refetch).toHaveBeenCalled();
  });
});

describe('DriverDetail — suppression', () => {
  const FREE = { ...DRIVER, has_movements: false };

  it('explains before trying why a driver with a history cannot be deleted', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText(/Suppression impossible\. Ce chauffeur figure dans l'historique des conteneurs/)).toBeInTheDocument();
  });

  it('explains a driver who drives a vehicle', () => {
    mockDriver({ ...FREE, vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } });
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText(/conduit le véhicule TRSRLT0018 : retirez-le d'abord/)).toBeInTheDocument();
  });

  it('confirms, deletes, announces it and goes back to the list', async () => {
    mockDriver(FREE);
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce chauffeur ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.deleteMutate).toHaveBeenCalledWith(4, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Chauffeur « Jean Mbarga » supprimé.');
    expect(location()).toBe('/drivers?status=actif');
  });

  it('shows the server refusal in the dialog', async () => {
    mockDriver(FREE);
    h.deleteMutate.mockImplementation((_id, { onError }) => onError(new Error('Impossible de supprimer Jean Mbarga : il figure dans 1 mouvement(s) de conteneur.')));
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Impossible de supprimer Jean Mbarga');
    expect(location()).toBe('/drivers/4');
  });

  it('hides the buttons a viewer cannot use', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toBeInTheDocument();
  });
});

describe('DriverDetail — états', () => {
  it('shows a skeleton while loading', () => {
    mockDriver(undefined, { isLoading: true, data: undefined });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement du chauffeur' })).toBeInTheDocument();
  });

  it('shows « not found » for a 404 and for an invalid id, the latter without any API call', () => {
    mockDriver(undefined, { data: undefined, isError: true, error: Object.assign(new Error('Chauffeur introuvable.'), { status: 404 }) });
    const { unmount } = renderPage();
    expect(screen.getByRole('heading', { name: 'Chauffeur introuvable' })).toBeInTheDocument();
    unmount();

    vi.clearAllMocks();
    asUser();
    mockDriver();
    mockMissions();
    renderPage('/drivers/abc');
    expect(screen.getByRole('heading', { name: 'Chauffeur introuvable' })).toBeInTheDocument();
    expect(h.useDriver).toHaveBeenCalledWith(null);
  });

  it('offers to retry on a server error', async () => {
    mockDriver(undefined, { data: undefined, isError: true, error: new Error('Impossible de joindre le serveur.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });
});

describe('DriverDetail — retour vers la page d’origine', () => {
  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/drivers/4', state }]}>
        <Routes>
          <Route path="/drivers/:id" element={<DriverDetail />} />
          <Route path="/vehicles/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from a vehicle: « Retour au véhicule »; the breadcrumb stays on the list', () => {
    renderFrom({ from: '/vehicles/7', fromState: { from: '/vehicles?status=disponible' } });

    expect(screen.getByRole('link', { name: 'Retour au véhicule' })).toHaveAttribute('href', '/vehicles/7');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Chauffeurs' })).toHaveAttribute('href', '/drivers');
  });

  it('a vehicle of the mission history brings back to this driver', async () => {
    renderFrom({ from: '/drivers?status=actif' });
    const [first] = within(screen.getByRole('region', { name: 'Historique des missions' })).getAllByRole('listitem');

    await userEvent.click(within(first).getByRole('link', { name: /TRSRLT0018/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/vehicles/7');
    expect(screen.getByTestId('from')).toHaveTextContent('/drivers/4');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/drivers?status=actif' });
  });
});
