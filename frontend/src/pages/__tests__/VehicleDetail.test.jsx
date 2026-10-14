import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VehicleDetail from '../VehicleDetail';

const h = vi.hoisted(() => ({
  useVehicle: vi.fn(),
  useVehicleMissions: vi.fn(),
  useDeleteVehicle: vi.fn(),
  useAssignDriver: vi.fn(),
  useUnassignDriver: vi.fn(),
  useDrivers: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useVehicles', () => ({
  useVehicle: h.useVehicle,
  useVehicleMissions: h.useVehicleMissions,
  useDeleteVehicle: h.useDeleteVehicle,
  useAssignDriver: h.useAssignDriver,
  useUnassignDriver: h.useUnassignDriver,
}));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const ADMIN = ['vehicles:read', 'vehicles:create', 'vehicles:update', 'vehicles:delete', 'vehicles:assign'];
const VIEWER = ['vehicles:read'];
const asUser = (permissions = ADMIN) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const VEHICLE = {
  id: 7,
  plate_number: 'TRSRLT0018',
  type: 'TRACTEUR',
  status: 'disponible',
  brand: 'Mercedes',
  model: 'Actros',
  year: 2019,
  mileage: 250000,
  driver_id: 12,
  created_at: '2026-02-01T08:00:00.000Z',
  driver: {
    id: 12,
    first_name: 'Jean',
    last_name: 'Mbarga',
    full_name: 'Jean Mbarga',
    phone: '+237699001122',
    permit_number: 'CM-PL-000012',
    permit_category: 'E',
    permit_expiry: '2099-05-01',
  },
  missions_count: 1,
  last_mission_at: '2026-10-01T08:00:00.000Z',
  has_movements: true,
  has_fuel_transactions: false,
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
    driver: { id: 12, full_name: 'Jean Mbarga' },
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
    booking: { id: 4, booking_number: 'MX1400004', is_deleted: true },
    client: null,
    driver: null,
    recorded_by: null,
  },
];

function mockVehicle(vehicle = VEHICLE, state = {}) {
  h.useVehicle.mockReturnValue({ data: vehicle, isLoading: false, isError: false, error: null, refetch: h.refetch, ...state });
}
function mockMissions(missions = MISSIONS, { total = missions.length, page = 1 } = {}) {
  h.useVehicleMissions.mockReturnValue({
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

function renderPage(path = '/vehicles/7', state = { from: '/vehicles?status=disponible' }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state }]}>
      <Routes>
        <Route
          path="/vehicles/:id"
          element={
            <>
              <VehicleDetail />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/vehicles" element={<LocationDisplay />} />
        <Route path="/vehicles/:id/edit" element={<LocationDisplay />} />
        <Route path="/containers/:id" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockVehicle();
  mockMissions();
  h.useDeleteVehicle.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
  h.useAssignDriver.mockReturnValue({ mutate: vi.fn(), isPending: false });
  h.useUnassignDriver.mockReturnValue({ mutate: vi.fn(), isPending: false });
  h.useDrivers.mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() });
});

describe('VehicleDetail — en-tête', () => {
  it('shows the breadcrumb, the plate, the badges and the model', () => {
    renderPage();

    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(breadcrumb).getByRole('link', { name: 'Véhicules' })).toHaveAttribute('href', '/vehicles?status=disponible');
    expect(screen.getByRole('heading', { level: 1, name: 'TRSRLT0018' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Copier l'immatriculation TRSRLT0018" })).toBeInTheDocument();
    expect(screen.getAllByText('Tracteur').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Disponible').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Mercedes Actros').length).toBeGreaterThan(0);
    expect(screen.getByText('Enregistré le 1 février 2026')).toBeInTheDocument();
  });

  it('goes back to the list it came from, filters included', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(location()).toBe('/vehicles?status=disponible');
  });

  it('falls back to the whole list without origin, never an external address', () => {
    renderPage('/vehicles/7', { from: '//evil.example' });

    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/vehicles');
  });

  it('opens the edit form with a way back to this detail', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(location()).toBe('/vehicles/7/edit');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/vehicles?status=disponible', returnTo: { to: '/vehicles/7' } });
  });

  it('shows only the way back to a viewer', () => {
    asUser(VIEWER);
    mockVehicle({ ...VEHICLE, driver_id: null, driver: null });
    renderPage();

    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chauffeur' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
    expect(screen.getByText('Un administrateur ou un superviseur peut en affecter un.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Affecter un chauffeur' })).not.toBeInTheDocument();
  });
});

describe('VehicleDetail — informations et chauffeur', () => {
  it('shows the vehicle information', () => {
    renderPage();

    const info = screen.getByRole('complementary', { name: 'Informations' });
    expect(info).toHaveTextContent('Mercedes Actros');
    expect(info).toHaveTextContent('2019');
    expect(info).toHaveTextContent(/250\s000\skm/);
    expect(info).toHaveTextContent('1 mission');
    expect(info).toHaveTextContent('Dernière le 01/10/2026 09:00');
  });

  it('shows the driver with a call link and the permit validity', () => {
    renderPage();

    const section = screen.getByRole('region', { name: 'Chauffeur' });
    expect(section).toHaveTextContent('Jean Mbarga');
    expect(within(section).getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(section).toHaveTextContent('Permis CM-PL-000012');
    expect(section).toHaveTextContent('catégorie E');
    expect(section).toHaveTextContent("Valide jusqu'au 01/05/2099");
  });

  it('flags an expired permit', () => {
    mockVehicle({ ...VEHICLE, driver: { ...VEHICLE.driver, permit_expiry: '2020-01-01' } });
    renderPage();

    expect(screen.getByRole('region', { name: 'Chauffeur' })).toHaveTextContent('Expiré depuis le 01/01/2020');
  });

  it('invites to assign a driver when there is none, in the dialog', async () => {
    mockVehicle({ ...VEHICLE, driver_id: null, driver: null });
    renderPage();

    await userEvent.click(within(screen.getByRole('region', { name: 'Chauffeur' })).getByRole('button', { name: 'Affecter un chauffeur' }));

    expect(screen.getByRole('dialog', { name: 'Chauffeur du véhicule TRSRLT0018' })).toBeInTheDocument();
  });

  it('says that the driver of a vehicle on a mission cannot change', () => {
    mockVehicle({ ...VEHICLE, status: 'en_mission' });
    renderPage();

    expect(screen.getByRole('region', { name: 'Chauffeur' })).toHaveTextContent(
      'Ce véhicule est en mission : son chauffeur ne peut pas changer avant la fin de la mission.'
    );
  });
});

describe('VehicleDetail — historique des missions', () => {
  it('lists the missions with container, booking, client, driver and author', () => {
    renderPage();

    const section = screen.getByRole('region', { name: 'Historique des missions' });
    expect(section).toHaveTextContent('2 mouvements');
    const [first, second] = within(section).getAllByRole('listitem');
    expect(within(first).getByRole('link', { name: 'MSCU1234567' })).toHaveAttribute('href', '/containers/5');
    expect(within(first).getByRole('link', { name: 'ZU1400003' })).toHaveAttribute('href', '/bookings/3');
    expect(within(first).getByRole('link', { name: 'TRANSIT SARL' })).toHaveAttribute('href', '/clients/9');
    expect(first).toHaveTextContent('Chauffeur : Jean Mbarga');
    expect(first).toHaveTextContent('par Awa Ndiaye');
    expect(second).toHaveTextContent('Annulée');
    expect(second).toHaveTextContent('« Mauvais conteneur »');
    expect(second).toHaveTextContent('supprimé');
    expect(second).toHaveTextContent('Auteur non enregistré');
  });

  it('waits for the vehicle before loading its history', () => {
    mockVehicle(null, { isLoading: true });
    renderPage();

    expect(h.useVehicleMissions).toHaveBeenLastCalledWith(null, { page: 1, limit: 10 });
  });

  it('paginates the history in the URL', async () => {
    mockMissions(MISSIONS, { total: 25, page: 1 });
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Page suivante' }));

    expect(location()).toBe('/vehicles/7?page=2');
  });

  it('explains an empty history', () => {
    mockMissions([]);
    renderPage();

    expect(screen.getByRole('region', { name: 'Historique des missions' })).toHaveTextContent("Aucune mission pour l'instant");
  });
});

describe('VehicleDetail — suppression', () => {
  it('says before trying why the vehicle cannot be deleted', () => {
    renderPage();

    const button = screen.getByRole('button', { name: 'Supprimer' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      "Suppression impossible. Ce véhicule figure dans l'historique des conteneurs, qui doit être conservé."
    );
  });

  it('deletes after confirmation and goes back to the list of origin', async () => {
    mockVehicle({ ...VEHICLE, has_movements: false });
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce véhicule ?' });
    expect(dialog).toHaveAccessibleDescription(
      'Le véhicule « TRSRLT0018 » (Tracteur) sera retiré de la flotte et Jean Mbarga sera libéré. Sa plaque pourra être réutilisée.'
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.showToast).toHaveBeenCalledWith('Véhicule « TRSRLT0018 » supprimé.');
    expect(location()).toBe('/vehicles?status=disponible');
  });
});

describe('VehicleDetail — états', () => {
  it('shows a skeleton while loading', () => {
    mockVehicle(null, { isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement du véhicule' })).toBeInTheDocument();
  });

  it('shows « not found » for a 404, and for an invalid id without calling the API', () => {
    mockVehicle(null, { isError: true, error: Object.assign(new Error('Véhicule introuvable.'), { status: 404 }) });
    const { unmount } = renderPage('/vehicles/99');
    expect(screen.getByRole('heading', { name: 'Véhicule introuvable' })).toBeInTheDocument();
    unmount();

    renderPage('/vehicles/abc');
    expect(screen.getByRole('heading', { name: 'Véhicule introuvable' })).toBeInTheDocument();
    expect(h.useVehicle).toHaveBeenLastCalledWith(null);
  });

  it('offers to retry another error', async () => {
    mockVehicle(null, { isError: true, error: new Error('Impossible de joindre le serveur.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });
});
