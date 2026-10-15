import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FUEL_STATS_KEY,
  fuelKey,
  useCreateFuelTransaction,
  useDeleteFuelTransaction,
  useFuelStations,
  useFuelStats,
  useFuelTransaction,
  useFuelTransactions,
  useUpdateFuelTransaction,
  useVehicleFuelStats,
} from '../useFuel';

const { fuelService } = vi.hoisted(() => ({
  fuelService: {
    getFuelTransactions: vi.fn(),
    getFuelAnomalies: vi.fn(),
    getFuelStats: vi.fn(),
    getVehicleFuelStats: vi.fn(),
    getFuelStations: vi.fn(),
    getFuelTransactionById: vi.fn(),
    createFuelTransaction: vi.fn(),
    updateFuelTransaction: vi.fn(),
    deleteFuelTransaction: vi.fn(),
    exportFuelCsv: vi.fn(),
  },
}));
vi.mock('../../services/fuelService', () => fuelService);

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const remove = vi.spyOn(queryClient, 'removeQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate, remove, queryClient };
}

const invalidatedKeys = (invalidate) => invalidate.mock.calls.map(([arg]) => arg.queryKey);
// Ce qu'une écriture de carburant rend périmé, véhicules compris (compteur, suppression).
const DEPENDENTS = [
  ['fuel-transactions'],
  ['fuel-anomalies'],
  ['fuel-stats'],
  ['fuel-stations'],
  ['fuel-vehicle-stats'],
  ['vehicles'],
  ['vehicle'],
  ['fuel-transaction'],
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requêtes', () => {
  it('useFuelTransactions passes the filters to the API', async () => {
    fuelService.getFuelTransactions.mockResolvedValue({ transactions: [], pagination: {} });
    const { result } = setup(() => useFuelTransactions({ station: 'Total', page: 2 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fuelService.getFuelTransactions).toHaveBeenCalledWith({ station: 'Total', page: 2 });
  });

  it('useFuelStats is cached per filter set', async () => {
    fuelService.getFuelStats.mockResolvedValue({ count: 3 });
    const { result, queryClient } = setup(() => useFuelStats({ vehicle_id: '7' }));

    await waitFor(() => expect(result.current.data).toEqual({ count: 3 }));
    expect(queryClient.getQueryData([...FUEL_STATS_KEY, { vehicle_id: '7' }])).toEqual({ count: 3 });
  });

  it('useFuelTransaction and useVehicleFuelStats wait for an id', async () => {
    const { result: none } = setup(() => useFuelTransaction(null));
    const { result: noVehicle } = setup(() => useVehicleFuelStats(''));
    expect(none.current.fetchStatus).toBe('idle');
    expect(noVehicle.current.fetchStatus).toBe('idle');

    fuelService.getFuelTransactionById.mockResolvedValue({ id: 31 });
    const { result, queryClient } = setup(() => useFuelTransaction(31));
    await waitFor(() => expect(result.current.data).toEqual({ id: 31 }));
    expect(queryClient.getQueryData(['fuel-transaction', '31'])).toEqual({ id: 31 });
  });

  it('useVehicleFuelStats asks for the requested months only', async () => {
    fuelService.getVehicleFuelStats.mockResolvedValue({ last_mileage: 152300 });
    const { result } = setup(() => useVehicleFuelStats('7', { months: 1 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fuelService.getVehicleFuelStats).toHaveBeenCalledWith('7', { months: 1 });
  });

  it('useFuelStations returns the list', async () => {
    fuelService.getFuelStations.mockResolvedValue([{ name: 'Total', count: 2 }]);
    const { result } = setup(() => useFuelStations());

    await waitFor(() => expect(result.current.data).toEqual([{ name: 'Total', count: 2 }]));
  });
});

describe('écritures', () => {
  it('a creation refreshes every fuel view and the vehicles', async () => {
    fuelService.createFuelTransaction.mockResolvedValue({ id: 31 });
    const { result, invalidate } = setup(() => useCreateFuelTransaction());

    await act(() => result.current.mutateAsync({ vehicle_id: 7 }));

    expect(invalidatedKeys(invalidate)).toEqual(expect.arrayContaining(DEPENDENTS));
  });

  it('an update sends the changes only and refreshes the same views', async () => {
    fuelService.updateFuelTransaction.mockResolvedValue({ id: 31 });
    const { result, invalidate } = setup(() => useUpdateFuelTransaction());

    await act(() => result.current.mutateAsync({ id: 31, data: { amount: 98000 } }));

    expect(fuelService.updateFuelTransaction).toHaveBeenCalledWith(31, { amount: 98000 });
    expect(invalidatedKeys(invalidate)).toEqual(expect.arrayContaining(DEPENDENTS));
  });

  it('a deletion drops the detail from the cache (no 404 refetch) and refreshes the rest', async () => {
    fuelService.deleteFuelTransaction.mockResolvedValue(null);
    const { result, invalidate, remove } = setup(() => useDeleteFuelTransaction());

    await act(() => result.current.mutateAsync(31));

    expect(remove).toHaveBeenCalledWith({ queryKey: fuelKey(31), exact: true });
    expect(invalidatedKeys(invalidate)).toEqual(expect.arrayContaining(DEPENDENTS));
  });

  it('a failed write refreshes nothing', async () => {
    fuelService.createFuelTransaction.mockRejectedValue(new Error('Kilométrage incohérent'));
    const { result, invalidate } = setup(() => useCreateFuelTransaction());

    await act(() => result.current.mutateAsync({}).catch(() => {}));

    expect(invalidate).not.toHaveBeenCalled();
  });
});
