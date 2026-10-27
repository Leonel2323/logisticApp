import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fuel from '../Fuel';

// Seuls les hooks de données, l'auth et le toast sont simulés : Table, FilterBar, Pagination,
// StatCard, StatusBadge et ConfirmDialog sont rendus pour de vrai.
const h = vi.hoisted(() => ({
  useFuelTransactions: vi.fn(),
  useFuelAnomalies: vi.fn(),
  useFuelStats: vi.fn(),
  useFuelStations: vi.fn(),
  useDeleteFuelTransaction: vi.fn(),
  useExportFuel: vi.fn(),
  useVehicleSearch: vi.fn(),
  useVehicle: vi.fn(),
  deleteMutate: vi.fn(),
  exportMutate: vi.fn(),
  refetch: vi.fn(),
  refetchStats: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useExports', () => import('../../test/exportsMock'));
import { exportsMock } from '../../test/exportsMock';
vi.mock('../../hooks/useFuel', () => ({
  useFuelTransactions: h.useFuelTransactions,
  useFuelAnomalies: h.useFuelAnomalies,
  useFuelStats: h.useFuelStats,
  useFuelStations: h.useFuelStations,
  useDeleteFuelTransaction: h.useDeleteFuelTransaction,
  useExportFuel: h.useExportFuel,
}));
vi.mock('../../hooks/useVehicles', () => ({ useVehicleSearch: h.useVehicleSearch, useVehicle: h.useVehicle }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const NNBSP = '\u202f';
const NBSP = '\u00a0';
// toHaveTextContent ramène toutes les espaces (insécables comprises) à une espace simple.
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const ADMIN = ['fuel:read', 'fuel:create', 'fuel:update', 'fuel:delete', 'fuel:anomalies'];
const SUPERVISOR = ['fuel:read', 'fuel:create', 'fuel:update', 'fuel:anomalies'];
const OPERATOR = ['fuel:read', 'fuel:create'];
const VIEWER = ['fuel:read'];
function asUser(permissions = ADMIN) {
  h.useAuth.mockReturnValue({ user: { id: 1 }, can: (permission) => permissions.includes(permission) });
}

const TRANSACTIONS = [
  {
    id: 31,
    vehicle_id: 7,
    quantity_liters: 260,
    amount: 215800,
    mileage: 101600,
    station: 'Total Bonabéri',
    transaction_date: '2026-08-10',
    distance_km: 400,
    cost_per_liter: 830,
    cost_per_km: 539.5,
    consumption_l_per_100km: 65,
    vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', brand: 'Mercedes', model: 'Actros', is_deleted: false },
    recorded_by: 'Awa Ndiaye',
    anomalies: [{ code: 'consommation_elevee', ratio: 2.18, value: 65, reference: 29.88 }],
  },
  {
    id: 30,
    vehicle_id: 8,
    quantity_liters: 80,
    amount: 66400,
    mileage: 50000,
    station: null,
    transaction_date: '2026-08-05',
    distance_km: null,
    cost_per_liter: 830,
    cost_per_km: null,
    consumption_l_per_100km: null,
    vehicle: { id: 8, plate_number: 'LT1234AB', type: 'PORTEUR', brand: null, model: null, is_deleted: false },
    recorded_by: null,
    anomalies: [],
  },
];
const STATS = {
  count: 8,
  total_liters: 968,
  total_amount: 853000,
  total_distance_km: 2000,
  cost_per_liter_avg: 881.2,
  cost_per_km_avg: 331.05,
  consumption_l_per_100km_avg: 36.9,
  anomalies_count: 2,
};

function mockList({ transactions = TRANSACTIONS, total = transactions.length, page = 1, limit = 10, ...state } = {}) {
  const result = {
    data: { transactions, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: h.refetch,
    ...state,
  };
  h.useFuelTransactions.mockReturnValue(result);
  h.useFuelAnomalies.mockReturnValue(result);
}

function mockStats(state = {}) {
  h.useFuelStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: h.refetchStats, ...state });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function StateProbe() {
  const location = useLocation();
  return <output data-testid="state">{JSON.stringify(location.state)}</output>;
}

function renderPage(url = '/fuel') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/fuel"
          element={
            <>
              <Fuel />
              <LocationProbe />
            </>
          }
        />
        <Route path="/fuel/new" element={<StateProbe />} />
        <Route path="/fuel/:id" element={<StateProbe />} />
        <Route path="/fuel/:id/edit" element={<StateProbe />} />
        <Route path="/vehicles/:id" element={<StateProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

const table = () => screen.getByRole('table');
const lastListQuery = () => h.useFuelTransactions.mock.calls.at(-1)[0];

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockList();
  mockStats();
  h.useFuelStations.mockReturnValue({ data: [{ name: 'Total Bonabéri', count: 12 }, { name: 'Tradex Bassa', count: 3 }], isLoading: false });
  h.useVehicleSearch.mockReturnValue({ vehicles: [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI' }], total: 1, isLoading: false, searching: false, onSearch: vi.fn() });
  h.useVehicle.mockReturnValue({ data: undefined, isError: false });
  h.useDeleteFuelTransaction.mockReturnValue({ mutate: h.deleteMutate, isPending: false });
  h.useExportFuel.mockReturnValue({ mutate: h.exportMutate, isPending: false });
});

const { createObjectURL: realCreateObjectURL, revokeObjectURL: realRevokeObjectURL } = URL;

afterEach(() => {
  vi.restoreAllMocks();
  // Même si un test échoue avant sa fin : les méthodes simulées ne passent jamais aux suivants.
  URL.createObjectURL = realCreateObjectURL;
  URL.revokeObjectURL = realRevokeObjectURL;
});

describe('en-tête et indicateurs', () => {
  it('shows the title, the live count and the main action for a creator', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Carburant' })).toBeInTheDocument();
    expect(screen.getByText('2 ravitaillements')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nouveau ravitaillement' })).toBeInTheDocument();
  });

  it('hides the creation for a read-only role', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau ravitaillement' })).not.toBeInTheDocument();
  });

  it('opens the form with this page (filters included) as the way back', async () => {
    const user = userEvent.setup();
    renderPage('/fuel?station=Total+Bonab%C3%A9ri');

    await user.click(screen.getByRole('button', { name: 'Nouveau ravitaillement' }));

    expect(JSON.parse(screen.getByTestId('state').textContent).returnTo.to).toBe('/fuel?station=Total+Bonab%C3%A9ri');
  });

  it('shows four KPIs of the selection, in French formats', () => {
    renderPage();

    const kpis = screen.getByRole('region', { name: 'Indicateurs de la sélection' });
    expect(within(kpis).getByRole('group', { name: `Total litres : 968${NBSP}L (8 ravitaillements)` })).toBeInTheDocument();
    expect(within(kpis).getByRole('group', { name: `Montant total : 853${NNBSP}000${NBSP}FCFA (331,05${NBSP}FCFA/km en moyenne)` })).toBeInTheDocument();
    expect(within(kpis).getByRole('group', { name: `Coût moyen par litre : 881,2${NBSP}FCFA/L (moyenne pondérée)` })).toBeInTheDocument();
    expect(
      within(kpis).getByRole('group', { name: `Consommation moyenne : 36,9${NBSP}L/100${NBSP}km (sur 2${NNBSP}000${NBSP}km parcourus)` })
    ).toBeInTheDocument();
  });

  it('computes the KPIs on the same filters as the list, without pagination', () => {
    renderPage('/fuel?vehicle_id=7&date_from=2026-08-01&page=2&limit=20');

    expect(h.useFuelStats).toHaveBeenLastCalledWith({ vehicle_id: '7', date_from: '2026-08-01' });
  });

  it('shows a skeleton, never a fake zero, while the KPIs load', () => {
    mockStats({ data: undefined, isLoading: true });
    renderPage();

    expect(screen.getByRole('group', { name: 'Total litres : chargement…' })).toBeInTheDocument();
    expect(screen.queryByText(`0${NBSP}L`)).not.toBeInTheDocument();
  });

  it('offers to retry when the KPIs fail', async () => {
    const user = userEvent.setup();
    mockStats({ data: undefined, isError: true });
    renderPage();

    expect(screen.getByText('Indicateurs indisponibles pour le moment.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetchStats).toHaveBeenCalled();
  });

  it('abbreviates a very large amount and gives the exact figure as hint', () => {
    mockStats({ data: { ...STATS, total_amount: 12345678 } });
    renderPage();

    expect(
      screen.getByRole('group', { name: `Montant total : 12,35${NBSP}M${NBSP}FCFA (exactement 12${NNBSP}345${NNBSP}678${NBSP}FCFA)` })
    ).toBeInTheDocument();
  });
});

describe('alerte anomalies', () => {
  it('warns a manager about suspicious transactions and filters them in one click', async () => {
    const user = userEvent.setup();
    renderPage();

    const banner = screen.getByRole('region', { name: 'Anomalies détectées' });
    expect(banner).toHaveTextContent('2 transactions suspectes dans cette sélection');
    await user.click(within(banner).getByRole('button', { name: 'Voir les transactions suspectes' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?suspectes=1');
    // La liste vient alors de /fuel/anomalies, avec les mêmes filtres.
    expect(h.useFuelAnomalies).toHaveBeenLastCalledWith({ page: 1, limit: 10 }, { enabled: true });
    expect(h.useFuelTransactions).toHaveBeenLastCalledWith({ page: 1, limit: 10 }, { enabled: false });
  });

  it('says when only suspicious transactions are shown, and goes back to all of them', async () => {
    const user = userEvent.setup();
    renderPage('/fuel?suspectes=1&station=Total');

    const banner = screen.getByRole('region', { name: 'Anomalies détectées' });
    expect(banner).toHaveTextContent('Seules les transactions suspectes sont affichées.');
    await user.click(within(banner).getByRole('button', { name: 'Afficher toutes les transactions' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?station=Total');
  });

  it('shows no banner when nothing is suspicious', () => {
    mockStats({ data: { ...STATS, anomalies_count: 0 } });
    renderPage();

    expect(screen.queryByRole('region', { name: 'Anomalies détectées' })).not.toBeInTheDocument();
  });

  it('never shows anomalies to an operator, even with ?suspectes=1 in the URL', () => {
    asUser(OPERATOR);
    const { anomalies_count: _hidden, ...withoutCount } = STATS;
    mockStats({ data: withoutCount });
    mockList({ transactions: TRANSACTIONS.map(({ anomalies: _a, ...rest }) => rest) });
    renderPage('/fuel?suspectes=1');

    expect(screen.queryByRole('region', { name: 'Anomalies détectées' })).not.toBeInTheDocument();
    expect(h.useFuelAnomalies).toHaveBeenLastCalledWith(expect.anything(), { enabled: false });
    expect(h.useFuelTransactions).toHaveBeenLastCalledWith(expect.anything(), { enabled: true });
  });
});

describe('filtres dans l’URL', () => {
  it('passes the cleaned filters and pagination to the API', () => {
    mockList({ total: 45, page: 2, limit: 20 });
    renderPage('/fuel?vehicle_id=7&station=Total&date_from=2026-08-01&date_to=2026-08-31&search=bona&page=2&limit=20');

    expect(lastListQuery()).toEqual({
      vehicle_id: '7',
      station: 'Total',
      date_from: '2026-08-01',
      date_to: '2026-08-31',
      search: 'bona',
      page: 2,
      limit: 20,
    });
  });

  it('never sends a value that would cause a 400 (hand-edited URL)', () => {
    renderPage(`/fuel?vehicle_id=abc&date_from=2026-02-30&date_to=hier&limit=999&page=-1&search=${'x'.repeat(150)}`);

    expect(lastListQuery()).toEqual({ search: 'x'.repeat(100), page: 1, limit: 10 });
  });

  it('puts an inverted period back in order', () => {
    renderPage('/fuel?date_from=2026-08-31&date_to=2026-08-01');

    expect(lastListQuery()).toMatchObject({ date_from: '2026-08-01', date_to: '2026-08-31' });
  });

  it('filters by date with native date pickers', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Du'), '2026-08-01');

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?date_from=2026-08-01');
  });

  it('offers the known stations, searchable', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('combobox', { name: 'Station' }));
    await user.click(screen.getByRole('option', { name: /Tradex Bassa/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?station=Tradex+Bassa');
  });

  it('names the filtered vehicle by its plate', () => {
    h.useVehicle.mockReturnValue({ data: { id: 7, plate_number: 'TRSRLT0018' }, isError: false });
    renderPage('/fuel?vehicle_id=7');

    expect(screen.getByRole('combobox', { name: 'Véhicule' })).toHaveValue('TRSRLT0018');
  });
});

describe('tableau', () => {
  it('shows each refuel with its figures, in French formats', () => {
    renderPage();

    const [, first, second] = within(table()).getAllByRole('row');
    // La date et le badge sont lus séparément, pas collés (« 10/08/2026Suspecte »).
    expect(within(first).getByRole('cell', { name: /^10\/08\/2026 Suspecte/ })).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'TRSRLT0018' })).toHaveAttribute('href', '/vehicles/7');
    expect(first).toHaveTextContent(plain(`260${NBSP}L`));
    expect(first).toHaveTextContent(plain(`215${NNBSP}800${NBSP}FCFA`));
    expect(first).toHaveTextContent(plain(`830${NBSP}FCFA/L`));
    expect(first).toHaveTextContent(plain(`101${NNBSP}600${NBSP}km`));
    expect(first).toHaveTextContent(plain(`+400${NBSP}km`));
    expect(first).toHaveTextContent('Total Bonabéri');
    expect(within(first).getByText('Suspecte')).toBeInTheDocument();

    expect(second).toHaveTextContent('Premier relevé');
    expect(second).toHaveTextContent('Non renseignée');
    expect(within(second).queryByText('Suspecte')).not.toBeInTheDocument();
  });

  it('right-aligns the figures', () => {
    renderPage();

    ['Quantité', 'Montant', 'Coût/L', 'Kilométrage'].forEach((label) => {
      expect(within(table()).getByRole('columnheader', { name: label })).toHaveClass('text-right');
    });
  });

  it.each([
    ['admin', ADMIN, ['Voir', 'Modifier', 'Supprimer']],
    ['supervisor', SUPERVISOR, ['Voir', 'Modifier']],
    ['operator', OPERATOR, ['Voir']],
    ['viewer', VIEWER, ['Voir']],
  ])('shows the actions allowed to the %s', (_role, permissions, actions) => {
    asUser(permissions);
    renderPage();

    const row = within(table()).getAllByRole('row')[1];
    // Ordre du DOM : liens et boutons nommés par aria-label (la plaque, simple lien, n'en a pas).
    const names = [...row.querySelectorAll('a[aria-label], button[aria-label]')].map((element) => element.getAttribute('aria-label'));
    expect(names).toEqual(actions.map((action) => `${action} le ravitaillement du 10/08/2026 (TRSRLT0018)`));
  });

  it('keeps the list (filters included) as the way back from the detail', () => {
    renderPage('/fuel?station=Total');

    const view = within(table()).getAllByRole('link', { name: /^Voir le ravitaillement du 10\/08\/2026/ })[0];
    expect(view).toHaveAttribute('href', '/fuel/31');
  });
});

describe('suppression', () => {
  it('asks for confirmation (focus on « Annuler »), then deletes and confirms', async () => {
    const user = userEvent.setup();
    h.deleteMutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await user.click(within(table()).getByRole('button', { name: 'Supprimer le ravitaillement du 10/08/2026 (TRSRLT0018)' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce ravitaillement ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    expect(dialog).toHaveTextContent(plain(`Le ravitaillement du 10/08/2026 (TRSRLT0018, 260${NBSP}L, 215${NNBSP}800${NBSP}FCFA) sera supprimé.`));
    expect(dialog).toHaveTextContent('Les coûts au kilomètre du plein suivant de ce véhicule seront recalculés.');

    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.deleteMutate).toHaveBeenCalledWith(31, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Ravitaillement du 10/08/2026 supprimé.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the reason when the server refuses', async () => {
    const user = userEvent.setup();
    h.deleteMutate.mockImplementation((_id, { onError }) => onError(new Error('Transaction de carburant introuvable.')));
    renderPage();

    await user.click(within(table()).getByRole('button', { name: /^Supprimer le ravitaillement du 10\/08\/2026/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('Transaction de carburant introuvable.');
  });
});

describe('export (PDF / Excel, Mes téléchargements)', () => {
  it('exports every filtered transaction (no pagination), as PDF or Excel', async () => {
    const user = userEvent.setup();
    exportsMock.create.mockImplementation((_payload, { onSuccess }) => onSuccess({ name: 'Carburant - 24/10/2026 11:02' }));
    renderPage('/fuel?date_from=2026-08-01&date_to=2026-08-31&page=2');

    await user.click(screen.getByRole('button', { name: 'Exporter' }));
    await user.click(screen.getByRole('menuitem', { name: /PDF/ }));

    expect(exportsMock.create).toHaveBeenCalledWith(
      { module: 'fuel', format: 'pdf', filters: { date_from: '2026-08-01', date_to: '2026-08-31' } },
      expect.any(Object)
    );
    expect(h.showToast).toHaveBeenCalledWith('Export prêt : « Carburant - 24/10/2026 11:02 ». Il est aussi dans Mes téléchargements.');

    await user.click(screen.getByRole('button', { name: 'Exporter' }));
    await user.click(screen.getByRole('menuitem', { name: /Excel/ }));
    expect(exportsMock.create).toHaveBeenLastCalledWith(expect.objectContaining({ format: 'xlsx' }), expect.any(Object));
  });

  it('exports only the suspicious transactions when they are the ones shown', async () => {
    const user = userEvent.setup();
    renderPage('/fuel?suspectes=1');

    await user.click(screen.getByRole('button', { name: 'Exporter' }));
    await user.click(screen.getByRole('menuitem', { name: /PDF/ }));

    expect(exportsMock.create).toHaveBeenCalledWith({ module: 'fuel', format: 'pdf', filters: { suspicious: true } }, expect.any(Object));
  });

  it('explains a refused export with the server message', async () => {
    const user = userEvent.setup();
    exportsMock.create.mockImplementation((_payload, { onError }) => onError(new Error('Trop de transactions à exporter (12 345)…')));
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Exporter' }));
    await user.click(screen.getByRole('menuitem', { name: /Excel/ }));

    expect(h.showToast).toHaveBeenCalledWith('Trop de transactions à exporter (12 345)…', 'error');
  });

  it('cannot export an empty selection, and says why before the attempt', async () => {
    const user = userEvent.setup();
    mockList({ transactions: [], total: 0 });
    renderPage();

    const button = screen.getByRole('button', { name: 'Exporter' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('title', 'Aucun enregistrement à exporter avec ces filtres.');
    await user.click(button);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('états de la liste', () => {
  it('shows a skeleton while loading', () => {
    mockList({ transactions: [], isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des ravitaillements' })).toBeInTheDocument();
  });

  it('invites a creator to record the first refuel', async () => {
    const user = userEvent.setup();
    mockList({ transactions: [], total: 0 });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Aucun ravitaillement' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer un ravitaillement' }));
    expect(screen.getByTestId('state')).toBeInTheDocument();
  });

  it('offers to clear the filters when they hide everything', async () => {
    const user = userEvent.setup();
    mockList({ transactions: [], total: 0 });
    renderPage('/fuel?station=Shell');

    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/fuel$/);
  });

  it('shows the error in French with a retry', async () => {
    const user = userEvent.setup();
    mockList({ transactions: [], isError: true, error: new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('goes back to the last page when the current one no longer exists', async () => {
    mockList({ transactions: [], total: 12, page: 5, limit: 10 });
    renderPage('/fuel?page=5');

    await act(async () => {});
    expect(screen.getByTestId('location')).toHaveTextContent('/fuel?page=2');
  });
});
