import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FuelNew from '../FuelNew';
import FuelEdit from '../FuelEdit';

const h = vi.hoisted(() => ({
  useFuelTransaction: vi.fn(),
  useCreateFuelTransaction: vi.fn(),
  useUpdateFuelTransaction: vi.fn(),
  useFuelStations: vi.fn(),
  useVehicleFuelStats: vi.fn(),
  useVehicleSearch: vi.fn(),
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  onSearch: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useFuel', () => ({
  useFuelTransaction: h.useFuelTransaction,
  useCreateFuelTransaction: h.useCreateFuelTransaction,
  useUpdateFuelTransaction: h.useUpdateFuelTransaction,
  useFuelStations: h.useFuelStations,
  useVehicleFuelStats: h.useVehicleFuelStats,
}));
vi.mock('../../hooks/useVehicles', () => ({ useVehicleSearch: h.useVehicleSearch }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const NNBSP = '\u202f';
const NBSP = '\u00a0';
// getByText ramène les espaces insécables du texte affiché à des espaces simples : idem pour l'attendu.
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
// Texte affiché : les espaces (insécables comprises) comparées comme des espaces simples.
const spaced = (text) => new RegExp(text.replace(/[\u00a0\u202f ]/g, '\\s').replace(/[()+]/g, '\\$&'));

const MANAGER = ['fuel:read', 'fuel:create', 'fuel:update'];
const OPERATOR = ['fuel:read', 'fuel:create'];
const asUser = (permissions = MANAGER) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const VEHICLES = [
  { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', brand: 'Mercedes', model: 'Actros', mileage: 152300 },
  { id: 8, plate_number: 'LT1234AB', type: 'PORTEUR', brand: null, model: null, mileage: null },
];
const TRANSACTION = {
  id: 31,
  vehicle_id: 7,
  quantity_liters: 120.5,
  amount: 99600,
  mileage: 152700,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  previous_mileage: 152300,
  distance_km: 400,
  cost_per_liter: 826.56,
  vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', brand: 'Mercedes', model: 'Actros', is_deleted: false, mileage: 152700, driver: null },
  anomalies: [],
};

function mockTransaction(transaction = TRANSACTION, state = {}) {
  h.useFuelTransaction.mockReturnValue({
    data: transaction,
    isLoading: false,
    isError: false,
    error: null,
    isFetchedAfterMount: true,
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

function renderAt(path, state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/fuel/new" element={<FuelNew />} />
        <Route path="/fuel/:id/edit" element={<FuelEdit />} />
        <Route path="/fuel/:id" element={<LocationDisplay />} />
        <Route path="/fuel" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;
const field = (name) => screen.getByLabelText(name, { exact: false });

async function chooseVehicle(user, plate = 'TRSRLT0018') {
  await user.click(screen.getByRole('combobox', { name: /Véhicule/ }));
  await user.click(screen.getByRole('option', { name: new RegExp(plate) }));
}

async function fillValid(user) {
  await chooseVehicle(user);
  await user.type(field('Quantité'), '120,5');
  await user.type(field('Montant'), '99 600');
  await user.type(field('Kilométrage'), '152 700');
  await user.type(field('Station'), ' Total Bonabéri ');
}

beforeEach(() => {
  vi.clearAllMocks();
  // Seule la date est figée (15/10/2026 à Douala) : les minuteries restent réelles pour userEvent.
  vi.useFakeTimers({ now: new Date('2026-10-15T10:00:00Z'), toFake: ['Date'] });
  asUser();
  mockTransaction();
  h.useVehicleSearch.mockReturnValue({ vehicles: VEHICLES, total: 2, isLoading: false, isError: false, searching: false, onSearch: h.onSearch });
  h.useVehicleFuelStats.mockImplementation((vehicleId) =>
    String(vehicleId) === '7'
      ? { data: { last_mileage: 152300, last_transaction_date: '2026-10-05' }, isLoading: false, isError: false }
      : { data: vehicleId ? { last_mileage: null, last_transaction_date: null } : undefined, isLoading: false, isError: false }
  );
  h.useFuelStations.mockReturnValue({ data: [{ name: 'Total Bonabéri', count: 12 }, { name: 'Tradex Bassa', count: 3 }] });
  h.useCreateFuelTransaction.mockReturnValue({ mutateAsync: h.createMutateAsync, isPending: false });
  h.useUpdateFuelTransaction.mockReturnValue({ mutateAsync: h.updateMutateAsync, isPending: false });
  h.createMutateAsync.mockResolvedValue({ id: 31, transaction_date: '2026-10-12', vehicle: { plate_number: 'TRSRLT0018' } });
  h.updateMutateAsync.mockResolvedValue({ ...TRANSACTION, amount: 98000 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('FuelNew', () => {
  it('starts on the vehicle, dated today in Douala, with the breadcrumb', () => {
    renderAt('/fuel/new');

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau ravitaillement' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Véhicule/ })).toHaveFocus();
    expect(field('Date du plein')).toHaveValue('2026-10-15');
    expect(field('Date du plein')).toHaveAttribute('max', '2026-10-15');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Carburant' })).toHaveAttribute('href', '/fuel');
  });

  it('refuses to send an incomplete refuel and lists what is missing', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await user.click(screen.getByRole('button', { name: 'Enregistrer le ravitaillement' }));

    expect(h.createMutateAsync).not.toHaveBeenCalled();
    const summary = await screen.findByRole('alert', { name: '4 champs sont à corriger' });
    expect(summary).toHaveFocus();
    ['Le véhicule est requis.', 'La quantité (en litres) est requise.', 'Le montant est requis.', 'Le kilométrage est requis.'].forEach((message) =>
      expect(screen.getByText(message, { selector: 'p' })).toBeInTheDocument()
    );
  });

  it.each([
    ['Quantité', '1200', `La quantité ne peut pas dépasser 1${NNBSP}000 litres par transaction.`],
    ['Quantité', '0', 'La quantité doit être supérieure à 0 litre.'],
    ['Quantité', '12,345', 'La quantité accepte au plus 2 décimales.'],
    ['Quantité', 'plein', 'Saisissez un nombre de litres, par exemple 120,5.'],
    ['Montant', 'cher', 'Saisissez un montant en FCFA, par exemple 99 600.'],
    ['Montant', '0', 'Le montant doit être supérieur à 0 FCFA.'],
    ['Kilométrage', '152,5', 'Saisissez le relevé du compteur en kilomètres entiers, par exemple 152 300.'],
    ['Kilométrage', '10000000', `Le kilométrage ne peut pas dépasser 9${NNBSP}999${NNBSP}999 km.`],
  ])('checks « %s » when leaving the field (%s)', async (label, value, message) => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await user.type(field(label), value);
    await user.tab();

    expect(await screen.findByText(plain(message), { selector: 'p' })).toBeInTheDocument();
  });

  it('refuses a date in the future', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await user.clear(field('Date du plein'));
    await user.type(field('Date du plein'), '2026-10-16');
    await user.tab();

    expect(await screen.findByText('La date du plein ne peut pas être dans le futur.', { selector: 'p' })).toBeInTheDocument();
  });

  it('shows the last reading of the chosen vehicle and refuses a lower odometer at once', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await chooseVehicle(user);
    expect(h.useVehicleFuelStats).toHaveBeenLastCalledWith('7', { months: 1 });
    expect(screen.getByText(spaced('Dernier relevé : 152 300 km le 05/10/2026.'))).toBeInTheDocument();

    await user.type(field('Kilométrage'), '152000');
    await user.tab();

    expect(
      await screen.findByText(
        plain(`Inférieur au dernier relevé de ce véhicule (152${NNBSP}300${NBSP}km le 05/10/2026) : le compteur ne peut pas reculer.`),
        { selector: 'p' }
      )
    ).toBeInTheDocument();
  });

  it('says when the vehicle has no refuel yet', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await chooseVehicle(user, 'LT1234AB');

    expect(screen.getByText('Premier plein enregistré pour ce véhicule : la consommation sera calculée au suivant.')).toBeInTheDocument();
  });

  it('previews the cost per litre, the distance and the consumption while typing', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await fillValid(user);

    const preview = screen.getByRole('group', { name: 'Aperçu des calculs' });
    expect(preview).toHaveTextContent(spaced('826,56 FCFA/L'));
    expect(preview).toHaveTextContent(spaced('+400 km'));
    expect(preview).toHaveTextContent(spaced('30,13 L/100 km'));
    expect(preview).toHaveTextContent(spaced('249 FCFA/km'));
  });

  it('suggests the known stations (one spelling per station)', () => {
    renderAt('/fuel/new');

    const list = document.getElementById(field('Station').getAttribute('list'));
    expect([...list.querySelectorAll('option')].map((option) => option.value)).toEqual(['Total Bonabéri', 'Tradex Bassa']);
  });

  it('creates the refuel with a clean payload, then opens its detail', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new', { returnTo: { to: '/fuel?station=Total', state: null } });

    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Enregistrer le ravitaillement' }));

    await waitFor(() =>
      expect(h.createMutateAsync).toHaveBeenCalledWith({
        vehicle_id: 7,
        transaction_date: '2026-10-15',
        quantity_liters: 120.5,
        amount: 99600,
        mileage: 152700,
        station: 'Total Bonabéri',
      })
    );
    expect(h.showToast).toHaveBeenCalledWith('Ravitaillement du 12/10/2026 enregistré (TRSRLT0018).');
    expect(location()).toBe('/fuel/31');
    // La fiche ramène à la liste telle qu'on l'a quittée.
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/fuel?station=Total' });
  });

  it('does not send an empty station', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await chooseVehicle(user);
    await user.type(field('Quantité'), '50');
    await user.type(field('Montant'), '41500');
    await user.type(field('Kilométrage'), '152400');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le ravitaillement' }));

    await waitFor(() => expect(h.createMutateAsync).toHaveBeenCalled());
    expect(h.createMutateAsync.mock.calls[0][0]).not.toHaveProperty('station');
  });

  it('places the odometer refusal of the server under the mileage field', async () => {
    const user = userEvent.setup();
    const message = `Kilométrage incohérent : 152${NNBSP}700 km dépasse le relevé du 14/10/2026 (152${NNBSP}600 km), pourtant postérieur. Vérifiez la date ou le kilométrage.`;
    h.createMutateAsync.mockRejectedValue(Object.assign(new Error(message), { status: 409 }));
    renderAt('/fuel/new');

    await fillValid(user);
    await user.click(screen.getByRole('button', { name: 'Enregistrer le ravitaillement' }));

    expect(await screen.findByText(plain(message), { selector: 'p' })).toBeInTheDocument();
    await waitFor(() => expect(field('Kilométrage')).toHaveFocus());
  });

  it('goes back to the page it came from on cancel', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new', { returnTo: { to: '/fuel?page=2', state: null } });

    await user.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(location()).toBe('/fuel?page=2');
  });

  it('asks before dropping a started input', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/new');

    await user.type(field('Quantité'), '50');
    await user.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(screen.getByRole('dialog', { name: 'Quitter la saisie ?' })).toBeInTheDocument();
  });
});

describe('FuelEdit', () => {
  it('fills the form with the refuel, in French formats', () => {
    renderAt('/fuel/31/edit');

    expect(screen.getByRole('heading', { level: 1, name: 'Modifier le ravitaillement du 12/10/2026' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Véhicule/ })).toHaveValue('TRSRLT0018');
    expect(field('Date du plein')).toHaveValue('2026-10-12');
    expect(field('Quantité')).toHaveValue('120,5');
    expect(field('Montant')).toHaveValue('99600');
    expect(field('Kilométrage')).toHaveValue('152700');
    expect(field('Station')).toHaveValue('Total Bonabéri');
    expect(screen.getByText(spaced('Relevé précédent : 152 300 km.'))).toBeInTheDocument();
  });

  it('sends only the changed fields, an emptied station as null', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/31/edit', { from: '/fuel?station=Total' });

    await user.clear(field('Montant'));
    await user.type(field('Montant'), '98 000');
    await user.clear(field('Station'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 31, data: { amount: 98000, station: null } }));
    expect(h.showToast).toHaveBeenCalledWith('Ravitaillement du 12/10/2026 modifié.');
    expect(location()).toBe('/fuel/31');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/fuel?station=Total' });
  });

  it('sends nothing when the input comes back to the saved values', async () => {
    const user = userEvent.setup();
    renderAt('/fuel/31/edit');

    await user.clear(field('Quantité'));
    await user.type(field('Quantité'), '120.50');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(location()).toBe('/fuel/31'));
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
  });

  it('waits for fresh data before filling the form', () => {
    mockTransaction(TRANSACTION, { isFetchedAfterMount: false });
    renderAt('/fuel/31/edit');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement du ravitaillement…');
  });

  it('shows « not found » for a 404 and for an invalid id, without calling the API for the latter', () => {
    mockTransaction(undefined, { isError: true, error: Object.assign(new Error('introuvable'), { status: 404 }) });
    const { unmount } = renderAt('/fuel/31/edit');
    expect(screen.getByRole('heading', { name: 'Ravitaillement introuvable' })).toBeInTheDocument();
    unmount();

    mockTransaction(undefined);
    renderAt('/fuel/abc/edit');
    expect(screen.getByRole('heading', { name: 'Ravitaillement introuvable' })).toBeInTheDocument();
    expect(h.useFuelTransaction).toHaveBeenLastCalledWith(null);
  });

  it('explains instead of failing when the profile cannot edit', () => {
    asUser(OPERATOR);
    renderAt('/fuel/31/edit');

    expect(screen.getByRole('heading', { name: 'Modification impossible' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la fiche' })).toHaveAttribute('href', '/fuel/31');
  });
});
