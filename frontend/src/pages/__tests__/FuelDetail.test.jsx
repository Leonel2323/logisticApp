import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FuelDetail from '../FuelDetail';
import LocationProbe from '../../test/LocationProbe';

const h = vi.hoisted(() => ({
  useFuelTransaction: vi.fn(),
  useDeleteFuelTransaction: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useFuel', () => ({ useFuelTransaction: h.useFuelTransaction, useDeleteFuelTransaction: h.useDeleteFuelTransaction }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const NNBSP = '\u202f';
const NBSP = '\u00a0';
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const ADMIN = ['fuel:read', 'fuel:create', 'fuel:update', 'fuel:delete', 'fuel:anomalies'];
const SUPERVISOR = ['fuel:read', 'fuel:create', 'fuel:update', 'fuel:anomalies'];
const OPERATOR = ['fuel:read', 'fuel:create'];
const asUser = (permissions = ADMIN) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const TRANSACTION = {
  id: 31,
  vehicle_id: 7,
  quantity_liters: 260,
  amount: 215800,
  mileage: 101600,
  station: 'Total Bonabéri',
  transaction_date: '2026-08-10',
  created_at: '2026-08-10T09:15:00.000Z',
  updated_at: '2026-08-11T14:02:00.000Z',
  created_by: 2,
  previous_mileage: 101200,
  distance_km: 400,
  cost_per_liter: 830,
  cost_per_km: 539.5,
  consumption_l_per_100km: 65,
  vehicle: {
    id: 7,
    plate_number: 'TRSRLT0018',
    type: 'TRACTEUR_SEMI',
    brand: 'Mercedes',
    model: 'Actros',
    is_deleted: false,
    mileage: 102000,
    driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+2376990011223344' },
  },
  recorded_by: 'Awa Ndiaye',
  anomalies: [
    {
      code: 'consommation_elevee',
      message: 'Consommation de 65 L/100 km : 2,18 fois la moyenne de ce véhicule (29,88 L/100 km).',
      value: 65,
      reference: 29.88,
      ratio: 2.18,
    },
  ],
};

function mockTransaction(transaction = TRANSACTION, state = {}) {
  h.useFuelTransaction.mockReturnValue({ data: transaction, isLoading: false, isError: false, error: null, refetch: h.refetch, ...state });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderAt(path = '/fuel/31', state = { from: '/fuel?station=Total' }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/fuel/:id" element={<FuelDetail />} />
        <Route path="/fuel/:id/edit" element={<LocationDisplay />} />
        <Route path="/fuel" element={<LocationDisplay />} />
        <Route path="/vehicles/:id" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockTransaction();
  h.useDeleteFuelTransaction.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
});

describe('FuelDetail', () => {
  it('shows the breadcrumb back to the filtered list and the refuel as a title', () => {
    renderAt();

    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(breadcrumb).getByRole('link', { name: 'Carburant' })).toHaveAttribute('href', '/fuel?station=Total');
    expect(screen.getByRole('heading', { level: 1, name: 'Ravitaillement du 10 août 2026' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'TRSRLT0018' })[0]).toHaveAttribute('href', '/vehicles/7');
  });

  it('shows the ticket and the computed consumption, in French formats', () => {
    renderAt();

    const ticket = screen.getByRole('region', { name: 'Ticket' });
    expect(ticket).toHaveTextContent(plain(`260${NBSP}L`));
    expect(ticket).toHaveTextContent(plain(`215${NNBSP}800${NBSP}FCFA`));
    expect(ticket).toHaveTextContent(plain(`830${NBSP}FCFA/L`));
    expect(ticket).toHaveTextContent('Total Bonabéri');

    const consumption = screen.getByRole('region', { name: 'Consommation' });
    expect(consumption).toHaveTextContent(plain(`101${NNBSP}600${NBSP}km`));
    expect(consumption).toHaveTextContent(plain(`101${NNBSP}200${NBSP}km`));
    expect(consumption).toHaveTextContent(plain(`+400${NBSP}km`));
    expect(consumption).toHaveTextContent(plain(`65${NBSP}L/100${NBSP}km`));
    expect(consumption).toHaveTextContent(plain(`539,5${NBSP}FCFA/km`));
  });

  it('explains why the consumption is unknown on a first refuel', () => {
    mockTransaction({ ...TRANSACTION, previous_mileage: null, distance_km: null, cost_per_km: null, consumption_l_per_100km: null, anomalies: [] });
    renderAt();

    expect(
      screen.getByText('Premier plein enregistré pour ce véhicule : la distance et la consommation seront connues au plein suivant.')
    ).toBeInTheDocument();
  });

  it('explains a zero distance', () => {
    mockTransaction({ ...TRANSACTION, previous_mileage: 101600, distance_km: 0, cost_per_km: null, consumption_l_per_100km: null, anomalies: [] });
    renderAt();

    expect(screen.getByText('Même relevé que le plein précédent : consommation non calculable.')).toBeInTheDocument();
  });

  it('details each anomaly for a manager', () => {
    renderAt();

    const anomalies = screen.getByRole('region', { name: 'Anomalies détectées' });
    expect(anomalies).toHaveTextContent('Consommation de 65 L/100 km : 2,18 fois la moyenne de ce véhicule (29,88 L/100 km).');
    expect(within(screen.getByRole('banner')).getByText('Surconsommation ×2,18')).toBeInTheDocument();
  });

  it('shows no anomaly section when the role does not receive them', () => {
    asUser(OPERATOR);
    const { anomalies: _hidden, ...withoutAnomalies } = TRANSACTION;
    mockTransaction(withoutAnomalies);
    renderAt();

    expect(screen.queryByRole('region', { name: 'Anomalies détectées' })).not.toBeInTheDocument();
  });

  it('shows the vehicle with its current driver and full phone number', () => {
    renderAt();

    const vehicle = screen.getByRole('region', { name: 'Véhicule' });
    expect(vehicle).toHaveTextContent('Tracteur + semi-remorque · Mercedes Actros');
    expect(vehicle).toHaveTextContent(plain(`102${NNBSP}000${NBSP}km`));
    expect(vehicle).toHaveTextContent('Jean Mbarga');
    expect(within(vehicle).getByRole('link', { name: /2376990011223344|\+237 6 99 00 11 22 33 44/ })).toHaveAttribute('href', 'tel:+2376990011223344');
  });

  it('keeps the plate of a deleted vehicle without a dead link', () => {
    mockTransaction({ ...TRANSACTION, vehicle: { ...TRANSACTION.vehicle, is_deleted: true, driver: null } });
    renderAt();

    expect(screen.queryByRole('link', { name: 'TRSRLT0018' })).not.toBeInTheDocument();
    expect(screen.getAllByText('(supprimé)').length).toBeGreaterThan(0);
  });

  it('shows who recorded the refuel and when (Douala time)', () => {
    renderAt();

    const trace = screen.getByRole('region', { name: 'Traçabilité' });
    expect(trace).toHaveTextContent('Awa Ndiaye');
    expect(trace).toHaveTextContent('10/08/2026 10:15');
    expect(trace).toHaveTextContent('11/08/2026 15:02');
  });

  it.each([
    ['admin', ADMIN, ['Modifier', 'Supprimer']],
    ['supervisor', SUPERVISOR, ['Modifier']],
    ['operator', OPERATOR, []],
  ])('shows the actions allowed to the %s', (_role, permissions, actions) => {
    asUser(permissions);
    renderAt();

    const header = screen.getByRole('banner');
    expect(within(header).queryByRole('link', { name: 'Modifier' }) !== null).toBe(actions.includes('Modifier'));
    expect(within(header).queryByRole('button', { name: 'Supprimer' }) !== null).toBe(actions.includes('Supprimer'));
  });

  it('opens the form with this page as the way back', async () => {
    const user = userEvent.setup();
    renderAt();

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Modifier' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel/31/edit');
  });

  it('deletes after confirmation, then goes back to the list it came from', async () => {
    const user = userEvent.setup();
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderAt();

    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce ravitaillement ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.deleteMutate).toHaveBeenCalledWith(31, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Ravitaillement du 10/08/2026 supprimé.');
    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?station=Total');
  });

  it('shows « not found » for a 404 and for an invalid id, without calling the API for the latter', () => {
    mockTransaction(undefined, { isError: true, error: Object.assign(new Error('introuvable'), { status: 404 }) });
    const { unmount } = renderAt();
    expect(screen.getByRole('heading', { name: 'Ravitaillement introuvable' })).toBeInTheDocument();
    unmount();

    mockTransaction(undefined);
    renderAt('/fuel/abc');
    expect(screen.getByRole('heading', { name: 'Ravitaillement introuvable' })).toBeInTheDocument();
    expect(h.useFuelTransaction).toHaveBeenLastCalledWith(null);
  });

  it('shows a skeleton while loading, and a French error with retry', async () => {
    const user = userEvent.setup();
    mockTransaction(undefined, { isLoading: true });
    const { unmount } = renderAt();
    expect(screen.getByRole('status', { name: 'Chargement du ravitaillement' })).toBeInTheDocument();
    unmount();

    mockTransaction(undefined, { isError: true, error: new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.') });
    renderAt();
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });
});

describe('FuelDetail — retour vers la page d’origine', () => {
  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/fuel/31', state }]}>
        <Routes>
          <Route path="/fuel/:id" element={<FuelDetail />} />
          <Route path="/vehicles/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from a vehicle: « Retour au véhicule »; the breadcrumb stays on the list', () => {
    renderFrom({ from: '/vehicles/7' });

    expect(screen.getByRole('link', { name: 'Retour au véhicule' })).toHaveAttribute('href', '/vehicles/7');
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Carburant' })).toHaveAttribute('href', '/fuel');
  });

  it('the vehicle link brings back to this refuel, its origin kept', async () => {
    renderFrom({ from: '/fuel?station=Total' });

    await userEvent.click(screen.getAllByRole('link', { name: 'TRSRLT0018' })[0]);

    expect(screen.getByTestId('location')).toHaveTextContent('/vehicles/7');
    expect(screen.getByTestId('from')).toHaveTextContent('/fuel/31');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/fuel?station=Total' });
  });
});
