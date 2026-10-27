import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VehicleDetail from '../VehicleDetail';
import LocationProbe from '../../test/LocationProbe';

const h = vi.hoisted(() => ({
  useVehicle: vi.fn(),
  useVehicleMissions: vi.fn(),
  useDeleteVehicle: vi.fn(),
  useAssignDriver: vi.fn(),
  useUnassignDriver: vi.fn(),
  useEndMission: vi.fn(),
  useStartMaintenance: vi.fn(),
  useEndMaintenance: vi.fn(),
  useAttachToTractor: vi.fn(),
  useVehicleSearch: vi.fn(),
  stateMutate: vi.fn(),
  attachMutate: vi.fn(),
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
  useEndMission: h.useEndMission,
  useStartMaintenance: h.useStartMaintenance,
  useEndMaintenance: h.useEndMaintenance,
  useAttachToTractor: h.useAttachToTractor,
  useVehicleSearch: h.useVehicleSearch,
}));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const ADMIN = ['vehicles:read', 'vehicles:create', 'vehicles:update', 'vehicles:delete', 'vehicles:assign', 'vehicles:end_mission'];
const OPERATOR = ['vehicles:read', 'vehicles:end_mission'];
const VIEWER = ['vehicles:read'];
const asUser = (permissions = ADMIN) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const VEHICLE = {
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
  open_mission_id: null,
  recent_missions: [],
};

const MISSIONS = [
  {
    id: 40,
    status: 'terminee',
    started_at: '2026-10-01T08:00:00.000Z',
    ended_at: '2026-10-01T15:30:00.000Z',
    cancelled_at: null,
    cancel_reason: null,
    container: { id: 5, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN' },
    booking: { id: 3, booking_number: 'ZU1400003', is_deleted: false },
    client: { id: 9, name: 'TRANSIT SARL' },
    driver: { id: 12, full_name: 'Jean Mbarga' },
    recorded_by: 'Awa Ndiaye',
    ended_by: 'Paul Etoa',
  },
  {
    id: 41,
    status: 'annulee',
    started_at: '2026-09-01T08:00:00.000Z',
    ended_at: null,
    cancelled_at: '2026-09-02T08:00:00.000Z',
    cancel_reason: 'Mauvais conteneur',
    container: { id: 6, container_number: 'MAEU7654321', type: '20FT', state: 'VIDE' },
    booking: { id: 4, booking_number: 'MX1400004', is_deleted: true },
    client: null,
    driver: null,
    recorded_by: null,
    ended_by: null,
  },
];

const OPEN_MISSION = {
  id: 42,
  status: 'en_cours',
  started_at: '2026-10-10T07:00:00.000Z',
  ended_at: null,
  cancelled_at: null,
  cancel_reason: null,
  container: { id: 8, container_number: 'CMAU1112223', type: '40HC', state: 'PLEIN' },
  booking: { id: 3, booking_number: 'ZU1400003', is_deleted: false },
  client: null,
  driver: { id: 12, full_name: 'Jean Mbarga' },
  recorded_by: 'Awa Ndiaye',
  ended_by: null,
};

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
  [h.useEndMission, h.useStartMaintenance, h.useEndMaintenance].forEach((hook) => hook.mockReturnValue({ mutate: h.stateMutate, isPending: false }));
  h.useAttachToTractor.mockReturnValue({ mutate: h.attachMutate, isPending: false });
  h.useVehicleSearch.mockReturnValue({ vehicles: [], total: 0, isLoading: false, isError: false, searching: false, onSearch: vi.fn(), refetch: vi.fn() });
  h.useDrivers.mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() });
});

describe('VehicleDetail — en-tête', () => {
  it('shows the breadcrumb, the plate, the badges and the model', () => {
    renderPage();

    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(breadcrumb).getByRole('link', { name: 'Véhicules' })).toHaveAttribute('href', '/vehicles?status=disponible');
    expect(screen.getByRole('heading', { level: 1, name: 'TRSRLT0018' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Copier l'immatriculation TRSRLT0018" })).toBeInTheDocument();
    expect(screen.getAllByText('Tracteur + semi-remorque').length).toBeGreaterThan(0);
    expect(screen.getAllByText('SRCE0122').length).toBeGreaterThan(0);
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
    expect(info).toHaveTextContent('TracteurTRSRLT0018Semi-remorqueSRCE0122');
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

  it('warns that a driver out of service for an expired permit cannot drive this vehicle', () => {
    mockVehicle({
      ...VEHICLE,
      driver: { ...VEHICLE.driver, permit_expiry: '2020-01-01', status: 'inactif', status_reason: 'permis_expire', status_auto: true },
    });
    renderPage();

    const warning = within(screen.getByRole('region', { name: 'Chauffeur' })).getByRole('note');
    expect(warning).toHaveTextContent(
      "Hors service — permis expiré : aucune sortie de conteneur n'est possible avec ce chauffeur jusqu'au renouvellement de son permis."
    );
  });

  it('warns that a driver put out of service cannot drive this vehicle', () => {
    mockVehicle({ ...VEHICLE, driver: { ...VEHICLE.driver, status: 'inactif', status_reason: 'conge', status_auto: false } });
    renderPage();

    expect(within(screen.getByRole('region', { name: 'Chauffeur' })).getByRole('note')).toHaveTextContent(
      "Hors service — Congé : aucune sortie de conteneur n'est possible avec ce chauffeur. Remettez-le en service ou retirez-le du véhicule."
    );
  });

  it('warns when the driver permit does not allow the vehicle type', () => {
    mockVehicle({ ...VEHICLE, driver: { ...VEHICLE.driver, status: 'actif', permit_category: 'D' } });
    renderPage();

    expect(within(screen.getByRole('region', { name: 'Chauffeur' })).getByRole('note')).toHaveTextContent(
      "Permis non conforme — permis de catégorie D : un tracteur + semi-remorque exige la catégorie E. Les sorties de conteneur avec ce chauffeur seront refusées."
    );
  });

  it('shows no warning for a driver in service with the right permit', () => {
    mockVehicle({ ...VEHICLE, driver: { ...VEHICLE.driver, status: 'actif' } });
    renderPage();

    expect(within(screen.getByRole('region', { name: 'Chauffeur' })).queryByRole('note')).not.toBeInTheDocument();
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
  it('lists the missions with their state, dates, container, booking, client, driver and authors', () => {
    renderPage();

    const section = screen.getByRole('region', { name: 'Historique des missions' });
    expect(section).toHaveTextContent('2 missions');
    const [first, second] = within(section).getAllByRole('listitem');
    expect(within(first).getByRole('link', { name: 'MSCU1234567' })).toHaveAttribute('href', '/containers/5');
    expect(within(first).getByRole('link', { name: 'ZU1400003' })).toHaveAttribute('href', '/bookings/3');
    expect(within(first).getByRole('link', { name: 'TRANSIT SARL' })).toHaveAttribute('href', '/clients/9');
    expect(first).toHaveTextContent('Terminée');
    expect(first).toHaveTextContent('Début 01/10/2026 09:00');
    expect(first).toHaveTextContent('Fin 01/10/2026 16:30');
    expect(first).toHaveTextContent('Chauffeur : Jean Mbarga');
    expect(first).toHaveTextContent('Traité par Awa Ndiaye');
    expect(first).toHaveTextContent('Terminée par Paul Etoa');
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

  it('reads the history in chronological order on request, kept in the URL from page 1', async () => {
    mockMissions(MISSIONS, { total: 25, page: 2 });
    renderPage('/vehicles/7?page=2');

    const group = screen.getByRole('group', { name: "Ordre de l'historique" });
    expect(within(group).getByRole('button', { name: 'Plus récentes' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Chronologique' }));

    expect(location()).toBe('/vehicles/7?order=asc');
    expect(h.useVehicleMissions).toHaveBeenLastCalledWith('7', { page: 1, limit: 10, order: 'asc' });
  });

  it('explains an empty history', () => {
    mockMissions([]);
    renderPage();

    expect(screen.getByRole('region', { name: 'Historique des missions' })).toHaveTextContent("Aucune mission pour l'instant");
  });
});

describe('VehicleDetail — état du véhicule', () => {
  it('ends the current mission after confirmation, with the displayed mission and a note', async () => {
    mockVehicle({ ...VEHICLE, status: 'en_mission', open_mission_id: 42, recent_missions: [OPEN_MISSION] });
    h.stateMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    asUser(OPERATOR);
    renderPage();

    const panel = screen.getByRole('region', { name: 'État du véhicule' });
    expect(panel).toHaveTextContent('En mission depuis le 10/10/2026 08:00, avec le conteneur CMAU1112223.');
    await userEvent.click(within(panel).getByRole('button', { name: 'Terminer la mission' }));

    const dialog = screen.getByRole('dialog', { name: 'Terminer la mission ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    expect(dialog).toHaveTextContent('CMAU1112223');
    await userEvent.type(within(dialog).getByLabelText(/Note/), 'Conteneur livré');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Terminer la mission' }));

    expect(h.stateMutate).toHaveBeenCalledWith({ id: 7, reason: 'Conteneur livré', missionId: 42 }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Mission terminée : TRSRLT0018 est de nouveau disponible.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the refusal of the server in the dialog', async () => {
    mockVehicle({ ...VEHICLE, status: 'en_mission', open_mission_id: 42, recent_missions: [OPEN_MISSION] });
    h.stateMutate.mockImplementation((_variables, { onError }) => onError(new Error("Cette mission n'est plus en cours : actualisez la page.")));
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Terminer la mission' }));
    const dialog = screen.getByRole('dialog', { name: 'Terminer la mission ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Terminer la mission' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent("Cette mission n'est plus en cours : actualisez la page.");
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it('puts an available vehicle into maintenance, then ends it', async () => {
    h.stateMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { unmount } = renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Mettre en maintenance' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Mettre en maintenance ?' })).getByRole('button', { name: 'Mettre en maintenance' }));
    expect(h.stateMutate).toHaveBeenLastCalledWith({ id: 7, reason: undefined }, expect.any(Object));
    expect(h.showToast).toHaveBeenLastCalledWith('TRSRLT0018 est en maintenance.');
    unmount();

    mockVehicle({ ...VEHICLE, status: 'maintenance' });
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Terminer la maintenance' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Terminer la maintenance ?' })).getByRole('button', { name: 'Terminer la maintenance' }));
    expect(h.showToast).toHaveBeenLastCalledWith('Maintenance terminée : TRSRLT0018 est de nouveau disponible.');
  });

  it('offers each action only to the profiles the server accepts', () => {
    asUser(VIEWER);
    mockVehicle({ ...VEHICLE, status: 'en_mission', open_mission_id: 42, recent_missions: [OPEN_MISSION] });
    const { unmount } = renderPage();
    expect(screen.queryByRole('button', { name: 'Terminer la mission' })).not.toBeInTheDocument();
    expect(screen.getByText('Un opérateur, un superviseur ou un administrateur termine la mission.')).toBeInTheDocument();
    unmount();

    // L'opérateur termine une mission, mais ne gère pas la maintenance.
    asUser(OPERATOR);
    mockVehicle();
    renderPage();
    expect(screen.queryByRole('button', { name: 'Mettre en maintenance' })).not.toBeInTheDocument();
  });

  it('asks to attach a former trailer to its tractor, then opens the tractor', async () => {
    mockVehicle({ ...VEHICLE, type: 'REMORQUE', plate_number: 'SRCE0007', trailer_plate_number: null });
    h.useVehicleSearch.mockReturnValue({
      vehicles: [
        { id: 4, plate_number: 'TRSRLT0004', trailer_plate_number: null, brand: 'Volvo', model: 'FH', driver: null },
        { id: 5, plate_number: 'TRSRLT0005', trailer_plate_number: 'SRCE0100', brand: null, model: null, driver: null },
      ],
      total: 2,
      isLoading: false,
      isError: false,
      searching: false,
      onSearch: vi.fn(),
      refetch: vi.fn(),
    });
    h.attachMutate.mockImplementation((_variables, { onSuccess }) => onSuccess({ tractor: { id: 4, plate_number: 'TRSRLT0004' } }));
    renderPage();

    expect(screen.queryByRole('region', { name: 'État du véhicule' })).not.toBeInTheDocument();
    // Elle ne se conduit pas : aucune affectation de chauffeur proposée.
    expect(screen.queryByRole('button', { name: 'Chauffeur' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Changer' })).not.toBeInTheDocument();
    const panel = screen.getByRole('region', { name: 'Remorque seule (ancien type)' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Rattacher à un tracteur' }));

    const dialog = screen.getByRole('dialog', { name: 'Rattacher la remorque SRCE0007' });
    expect(dialog).toHaveTextContent('Jean Mbarga est libéré');
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Tracteur/ }));
    // Un tracteur qui a déjà sa semi-remorque n'est pas proposé.
    expect(within(dialog).getAllByRole('option').map((option) => option.textContent)).toEqual(['TRSRLT0004Volvo FH']);
    await userEvent.click(within(dialog).getByRole('option', { name: /TRSRLT0004/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Rattacher au tracteur' }));

    expect(h.attachMutate).toHaveBeenCalledWith({ id: 7, tractorId: '4', reason: undefined }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Remorque SRCE0007 rattachée au tracteur TRSRLT0004.');
    expect(location()).toBe('/vehicles/4');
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
      'Le véhicule « TRSRLT0018 » (Tracteur + semi-remorque) sera retiré de la flotte et Jean Mbarga sera libéré. Sa plaque pourra être réutilisée.'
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

describe('VehicleDetail — retour vers la page d’origine', () => {
  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/vehicles/7', state }]}>
        <Routes>
          <Route path="/vehicles/:id" element={<VehicleDetail />} />
          <Route path="/containers/:id" element={<LocationProbe />} />
          <Route path="/fuel" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from the fuel list: says « Retour au carburant » (not « à la liste ») and goes back there', async () => {
    renderFrom({ from: '/fuel?vehicle_id=7' });

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Véhicules' })).toHaveAttribute('href', '/vehicles');
    await userEvent.click(screen.getByRole('link', { name: 'Retour au carburant' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?vehicle_id=7');
  });

  it('a container of the mission history brings back to this vehicle', async () => {
    renderFrom({ from: '/vehicles?status=disponible' });
    const [first] = within(screen.getByRole('region', { name: 'Historique des missions' })).getAllByRole('listitem');

    await userEvent.click(within(first).getByRole('link', { name: 'MSCU1234567' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/containers/5');
    expect(screen.getByTestId('from')).toHaveTextContent('/vehicles/7');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/vehicles?status=disponible' });
  });
});
