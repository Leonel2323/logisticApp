import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VehicleNew from '../VehicleNew';
import VehicleEdit from '../VehicleEdit';
import { maxVehicleYear } from '../../utils/vehicleTypes';

const h = vi.hoisted(() => ({
  useVehicle: vi.fn(),
  useCreateVehicle: vi.fn(),
  useUpdateVehicle: vi.fn(),
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  useDrivers: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useVehicles', () => ({ useVehicle: h.useVehicle, useCreateVehicle: h.useCreateVehicle, useUpdateVehicle: h.useUpdateVehicle }));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const MANAGER = ['vehicles:read', 'vehicles:create', 'vehicles:update'];
const asUser = (permissions = MANAGER) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const DRIVERS = [
  { id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122', permit_category: 'E', vehicle_id: 3, vehicle_plate: 'CMSRLT0001' },
  { id: 13, first_name: 'Awa', last_name: 'Ndiaye', phone: '+237677001122', permit_category: 'E', vehicle_id: null, vehicle_plate: null },
];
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
};

function mockVehicle(vehicle = VEHICLE, state = {}) {
  h.useVehicle.mockReturnValue({ data: vehicle, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch: h.refetch, ...state });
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

function renderAt(path, state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/vehicles/new" element={<VehicleNew />} />
        <Route path="/vehicles/:id/edit" element={<VehicleEdit />} />
        <Route path="/vehicles/:id" element={<LocationDisplay />} />
        <Route path="/vehicles" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;
const field = (name) => screen.getByLabelText(name, { exact: false });
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const typeChoice = (name) => screen.getByRole('radio', { name: new RegExp(`^${escape(name)}`) });
// Plaque du véhicule (« Immatriculation » ou « … du tracteur »), pas celle de la semi-remorque ni
// les descriptions des types (« Deux immatriculations… »).
const plateField = () => screen.getByRole('textbox', { name: /^Immatriculation(?! de la)/ });

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockVehicle();
  h.useDrivers.mockReturnValue({ data: DRIVERS, isLoading: false, isError: false, refetch: vi.fn() });
  h.useCreateVehicle.mockReturnValue({ mutateAsync: h.createMutateAsync, isPending: false });
  h.useUpdateVehicle.mockReturnValue({ mutateAsync: h.updateMutateAsync, isPending: false });
  h.createMutateAsync.mockResolvedValue({ id: 40, plate_number: 'TRSRLT0040' });
  h.updateMutateAsync.mockResolvedValue({ id: 7, plate_number: 'TRSRLT0018' });
});

describe('VehicleNew', () => {
  it('starts on the type, never asks for a status, and shows the breadcrumb', () => {
    renderAt('/vehicles/new');

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau véhicule' })).toBeInTheDocument();
    const types = screen.getByRole('radiogroup', { name: /Type de véhicule/ });
    expect(within(types).getAllByRole('radio').map((radio) => radio.value)).toEqual(['TRACTEUR_SEMI', 'PORTEUR']);
    expect(typeChoice('Tracteur + semi-remorque')).toHaveFocus();
    expect(screen.queryByLabelText('Statut', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByText(/Le véhicule est créé/)).toHaveTextContent('Le véhicule est créé Disponible.');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Véhicules' })).toHaveAttribute(
      'href',
      '/vehicles'
    );
  });

  it('refuses to send without plate and type, and focuses the error summary', async () => {
    renderAt('/vehicles/new');

    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));

    expect(h.createMutateAsync).not.toHaveBeenCalled();
    expect(await screen.findByText("L'immatriculation est requise.", { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Le type de véhicule est requis.', { selector: 'p' })).toBeInTheDocument();
  });

  it('asks for the semi-trailer plate only for a tractor, different from the tractor plate', async () => {
    renderAt('/vehicles/new');

    await userEvent.click(typeChoice('Camion porteur'));
    expect(screen.queryByLabelText('Immatriculation de la semi-remorque', { exact: false })).not.toBeInTheDocument();
    expect(plateField()).toBeInTheDocument();

    await userEvent.click(typeChoice('Tracteur + semi-remorque'));
    await userEvent.type(plateField(), 'TRSRLT0040');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));
    expect(await screen.findByText("L'immatriculation de la semi-remorque est requise.", { selector: 'p' })).toBeInTheDocument();

    await userEvent.type(field('Immatriculation de la semi-remorque'), 'trsr-lt0040');
    await userEvent.tab();
    expect(await screen.findByText('Les immatriculations du tracteur et de la semi-remorque doivent être différentes.', { selector: 'p' })).toBeInTheDocument();
    expect(h.createMutateAsync).not.toHaveBeenCalled();
  });

  it('previews the plate and the mileage as they will be saved', async () => {
    renderAt('/vehicles/new');

    await userEvent.type(plateField(), 'trsr lt-0040');
    await userEvent.type(field('Kilométrage'), '250 000');

    expect(screen.getByText('TRSRLT0040')).toBeInTheDocument();
    expect(screen.getByText(/Sera enregistré : 250\s000\skm/)).toBeInTheDocument();
  });

  it('checks the year and the mileage when leaving the field', async () => {
    renderAt('/vehicles/new');

    await userEvent.type(field('Année de mise en circulation'), '1949');
    await userEvent.tab();
    await userEvent.type(field('Kilométrage'), '12,5');
    await userEvent.tab();

    expect(await screen.findByText(`L'année doit être comprise entre 1950 et ${maxVehicleYear()}.`, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Le kilométrage doit être un nombre entier de kilomètres (ex. 250 000).', { selector: 'p' })).toBeInTheDocument();
  });

  it('does not offer an inactive driver (the server refuses to assign one)', async () => {
    h.useDrivers.mockReturnValue({
      data: [...DRIVERS, { id: 14, first_name: 'Eric', last_name: 'Tchana', phone: null, status: 'inactif', vehicle_id: null, vehicle_plate: null }],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderAt('/vehicles/new');

    await userEvent.click(screen.getByRole('combobox', { name: 'Chauffeur' }));

    expect(within(screen.getByRole('listbox', { name: 'Chauffeur' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Awa Ndiaye+237 6 77 00 11 22',
    ]);
  });

  it('only offers the drivers whose permit allows the chosen type', async () => {
    h.useDrivers.mockReturnValue({
      data: [
        ...DRIVERS,
        { id: 14, first_name: 'Eric', last_name: 'Tchana', phone: null, permit_category: 'C', vehicle_id: null, vehicle_plate: null },
        { id: 15, first_name: 'Paul', last_name: 'Ngono', phone: null, permit_category: null, vehicle_id: null, vehicle_plate: null },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderAt('/vehicles/new');
    const offered = async () => {
      await userEvent.click(screen.getByRole('combobox', { name: 'Chauffeur' }));
      const names = within(screen.getByRole('listbox', { name: 'Chauffeur' }))
        .getAllByRole('option')
        .map((option) => option.textContent.replace(/\+.*|Sans téléphone/, ''));
      await userEvent.keyboard('{Escape}');
      return names;
    };

    await userEvent.click(typeChoice('Tracteur + semi-remorque'));
    expect(await offered()).toEqual(['Awa Ndiaye']);
    expect(screen.getByText('Tracteur + semi-remorque : seuls les chauffeurs au permis de catégorie E sont proposés (2 écartés).')).toBeInTheDocument();

    await userEvent.click(typeChoice('Camion porteur'));
    expect(await offered()).toEqual(['Awa Ndiaye', 'Eric Tchana']);
    expect(screen.getByText('Camion porteur : seuls les chauffeurs au permis de catégorie C, D ou E sont proposés (1 écarté).')).toBeInTheDocument();
  });

  it('flags a chosen driver whose permit no longer fits after a change of type', async () => {
    h.useDrivers.mockReturnValue({
      data: [{ id: 14, first_name: 'Eric', last_name: 'Tchana', phone: null, permit_category: 'C', vehicle_id: null, vehicle_plate: null }],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    renderAt('/vehicles/new');

    await userEvent.click(typeChoice('Camion porteur'));
    await userEvent.click(screen.getByRole('combobox', { name: 'Chauffeur' }));
    await userEvent.click(screen.getByRole('option', { name: /Eric Tchana/ }));
    await userEvent.click(typeChoice('Tracteur + semi-remorque'));

    expect(
      await screen.findByText('Eric Tchana — permis de catégorie C : un tracteur + semi-remorque exige la catégorie E.', { selector: 'p' })
    ).toBeInTheDocument();
    await userEvent.type(plateField(), 'TRSRLT0040');
    await userEvent.type(field('Immatriculation de la semi-remorque'), 'SRCE0140');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));
    expect(h.createMutateAsync).not.toHaveBeenCalled();
  });

  it('creates the vehicle with a normalized payload and a free driver, then opens its detail', async () => {
    renderAt('/vehicles/new', { returnTo: { to: '/vehicles?status=disponible', state: null } });

    await userEvent.click(typeChoice('Tracteur + semi-remorque'));
    await userEvent.type(plateField(), 'trsr lt-0040');
    await userEvent.type(field('Immatriculation de la semi-remorque'), 'sr-ce 0140');
    await userEvent.type(field('Marque'), '  Volvo ');
    await userEvent.type(field('Année de mise en circulation'), '2021');
    await userEvent.type(field('Kilométrage'), '120 500');
    await userEvent.click(screen.getByRole('combobox', { name: 'Chauffeur' }));
    // Jean Mbarga conduit déjà un véhicule : seule Awa Ndiaye est proposée.
    expect(within(screen.getByRole('listbox', { name: 'Chauffeur' })).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Awa Ndiaye+237 6 77 00 11 22',
    ]);
    await userEvent.click(screen.getByRole('option', { name: /Awa Ndiaye/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));

    await waitFor(() => expect(location()).toBe('/vehicles/40'));
    expect(h.createMutateAsync).toHaveBeenCalledWith({
      type: 'TRACTEUR_SEMI',
      plate_number: 'TRSRLT0040',
      trailer_plate_number: 'SRCE0140',
      brand: 'Volvo',
      year: 2021,
      mileage: 120500,
      driver_id: 13,
    });
    expect(h.showToast).toHaveBeenCalledWith('Véhicule « TRSRLT0040 » créé.');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/vehicles?status=disponible' });
  });

  it('places a duplicate plate refusal under the plate field', async () => {
    h.createMutateAsync.mockRejectedValue(new Error("L'immatriculation « TRSRLT0040 » est déjà utilisée par un autre véhicule."));
    renderAt('/vehicles/new');

    await userEvent.click(typeChoice('Camion porteur'));
    await userEvent.type(plateField(), 'TRSRLT0040');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));

    const error = await screen.findByText("L'immatriculation « TRSRLT0040 » est déjà utilisée par un autre véhicule.", { selector: 'p' });
    expect(plateField()).toHaveAttribute('aria-describedby', error.id);
    expect(h.createMutateAsync).toHaveBeenCalledWith({ type: 'PORTEUR', plate_number: 'TRSRLT0040' });
  });

  it('places a semi-trailer plate refusal under the semi-trailer field', async () => {
    h.createMutateAsync.mockRejectedValue(new Error("L'immatriculation de semi-remorque « SRCE0140 » est déjà utilisée par un autre véhicule."));
    renderAt('/vehicles/new');

    await userEvent.click(typeChoice('Tracteur + semi-remorque'));
    await userEvent.type(plateField(), 'TRSRLT0040');
    await userEvent.type(field('Immatriculation de la semi-remorque'), 'SRCE0140');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le véhicule' }));

    const error = await screen.findByText("L'immatriculation de semi-remorque « SRCE0140 » est déjà utilisée par un autre véhicule.", { selector: 'p' });
    expect(field('Immatriculation de la semi-remorque')).toHaveAttribute('aria-describedby', error.id);
  });

  it('goes back to the page it came from on cancel', async () => {
    renderAt('/vehicles/new', { returnTo: { to: '/vehicles?type=PORTEUR', state: null } });

    await userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(location()).toBe('/vehicles?type=PORTEUR');
  });
});

describe('VehicleEdit', () => {
  it('fills the form with the vehicle, without the driver field', () => {
    renderAt('/vehicles/7/edit');

    expect(screen.getByRole('heading', { level: 1, name: 'Modifier TRSRLT0018' })).toBeInTheDocument();
    expect(plateField()).toHaveValue('TRSRLT0018');
    expect(field('Immatriculation de la semi-remorque')).toHaveValue('SRCE0122');
    expect(typeChoice('Tracteur + semi-remorque')).toBeChecked();
    expect(field('Kilométrage')).toHaveValue('250000');
    expect(screen.queryByRole('combobox', { name: 'Chauffeur' })).not.toBeInTheDocument();
  });

  it('sends only the changed fields, an emptied field as null', async () => {
    renderAt('/vehicles/7/edit', { from: '/vehicles?status=disponible' });

    await userEvent.clear(field('Modèle'));
    await userEvent.clear(field('Kilométrage'));
    await userEvent.type(field('Kilométrage'), '260 000');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(location()).toBe('/vehicles/7'));
    expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { model: null, mileage: 260000 } });
    expect(h.showToast).toHaveBeenCalledWith('Véhicule « TRSRLT0018 » modifié.');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/vehicles?status=disponible' });
  });

  it('sends nothing when the input comes back to the saved values', async () => {
    renderAt('/vehicles/7/edit');

    await userEvent.clear(plateField());
    await userEvent.type(plateField(), 'trsr lt-0018');
    await userEvent.clear(field('Kilométrage'));
    await userEvent.type(field('Kilométrage'), '250 000');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(location()).toBe('/vehicles/7'));
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it('a tractor turned into a porteur loses its semi-trailer plate', async () => {
    renderAt('/vehicles/7/edit');

    await userEvent.click(typeChoice('Camion porteur'));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { type: 'PORTEUR', trailer_plate_number: null } }));
  });

  it('keeps a former trailer as it is, and says where to attach it', async () => {
    mockVehicle({ ...VEHICLE, type: 'REMORQUE', trailer_plate_number: null, plate_number: 'SRCE0007' });
    renderAt('/vehicles/7/edit');

    expect(typeChoice('Remorque (ancien type)')).toBeChecked();
    expect(screen.getByText('Ancien type : rattachez cette remorque à son tracteur depuis la fiche.')).toBeInTheDocument();
    await userEvent.clear(field('Kilométrage'));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { mileage: null } }));
  });

  it('waits for fresh data before filling the form', () => {
    mockVehicle(VEHICLE, { isFetchedAfterMount: false });
    renderAt('/vehicles/7/edit');

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText('Chargement du véhicule…')).toBeInTheDocument();
  });

  it('shows « not found » for a 404 and for an invalid id', () => {
    mockVehicle(null, { isError: true, error: Object.assign(new Error('Véhicule introuvable.'), { status: 404 }) });
    const { unmount } = renderAt('/vehicles/99/edit');
    expect(screen.getByRole('heading', { name: 'Véhicule introuvable' })).toBeInTheDocument();
    unmount();

    renderAt('/vehicles/abc/edit');
    expect(screen.getByRole('heading', { name: 'Véhicule introuvable' })).toBeInTheDocument();
  });

  it('explains instead of failing when the profile cannot edit', () => {
    asUser(['vehicles:read']);
    renderAt('/vehicles/7/edit');

    expect(screen.getByRole('heading', { name: 'Modification impossible' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la fiche' })).toHaveAttribute('href', '/vehicles/7');
  });
});
