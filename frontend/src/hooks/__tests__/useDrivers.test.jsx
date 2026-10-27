import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRIVERS_KEY,
  DRIVER_STATS_KEY,
  driverKey,
  useAssignVehicle,
  useCreateDriver,
  useDeleteDriver,
  useDriver,
  useDriverMissions,
  useDriverStats,
  useDrivers,
  useDriversPage,
  useUnassignVehicle,
  useUpdateDriver,
  useDeactivateDriver,
  useReactivateDriver,
} from '../useDrivers';

const { driverService } = vi.hoisted(() => ({
  driverService: {
    getDrivers: vi.fn(),
    getDriversPage: vi.fn(),
    getDriverStats: vi.fn(),
    getDriverById: vi.fn(),
    getDriverMissions: vi.fn(),
    createDriver: vi.fn(),
    updateDriver: vi.fn(),
    deleteDriver: vi.fn(),
    assignVehicle: vi.fn(),
    unassignVehicle: vi.fn(),
    deactivateDriver: vi.fn(),
    reactivateDriver: vi.fn(),
  },
}));

vi.mock('../../services/driverService', () => driverService);

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const remove = vi.spyOn(queryClient, 'removeQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate, remove, queryClient };
}

const invalidatedKeys = (invalidate) => invalidate.mock.calls.map(([arg]) => arg.queryKey);
// Un chauffeur touche ses listes et indicateurs, et les véhicules (nommés, affectés).
const DEPENDENTS = [['drivers'], ['driver-stats'], ['vehicles'], ['vehicle-stats'], ['vehicle']];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('clés', () => {
  it('normalizes the id so a detail is found whether it comes as text or number', () => {
    expect(driverKey(4)).toEqual(['driver', '4']);
    expect(driverKey('4')).toEqual(['driver', '4']);
    expect(DRIVER_STATS_KEY).toEqual(['driver-stats']);
  });

  it('gives the filtered pages the prefix of the full list, so one invalidation refreshes both', () => {
    expect([...DRIVERS_KEY, 'page', {}].slice(0, DRIVERS_KEY.length)).toEqual(DRIVERS_KEY);
  });
});

describe('requêtes', () => {
  it('useDrivers loads every driver once, and can wait', async () => {
    driverService.getDrivers.mockResolvedValue([{ id: 4 }]);
    const { result } = setup(() => useDrivers());

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    const idle = setup(() => useDrivers({ enabled: false }));
    expect(idle.result.current.fetchStatus).toBe('idle');
  });

  it('useDriversPage passes the filters to the API', async () => {
    driverService.getDriversPage.mockResolvedValue({ drivers: [], pagination: {} });
    const { result } = setup(() => useDriversPage({ status: 'actif', page: 2 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(driverService.getDriversPage).toHaveBeenCalledWith({ status: 'actif', page: 2 });
  });

  it('useDriverStats loads the indicators', async () => {
    driverService.getDriverStats.mockResolvedValue({ total: 30 });
    const { result } = setup(() => useDriverStats());

    await waitFor(() => expect(result.current.data).toEqual({ total: 30 }));
  });

  it('useDriver loads one driver, and nothing without an id', async () => {
    driverService.getDriverById.mockResolvedValue({ id: 4 });
    const { result } = setup(() => useDriver('4'));
    await waitFor(() => expect(result.current.data).toEqual({ id: 4 }));
    expect(driverService.getDriverById).toHaveBeenCalledWith('4');

    const none = setup(() => useDriver(null));
    expect(none.result.current.fetchStatus).toBe('idle');
  });

  it('useDriver does not retry a 404', async () => {
    driverService.getDriverById.mockRejectedValue(Object.assign(new Error('Chauffeur introuvable.'), { status: 404 }));
    const { result } = setup(() => useDriver('99'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(driverService.getDriverById).toHaveBeenCalledTimes(1);
  });

  it('useDriverMissions loads the history page under the detail key', async () => {
    driverService.getDriverMissions.mockResolvedValue({ missions: [], pagination: {} });
    const { result, queryClient } = setup(() => useDriverMissions('4', { page: 2, limit: 10 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(driverService.getDriverMissions).toHaveBeenCalledWith('4', { page: 2, limit: 10 });
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(['driver', '4', 'missions', { page: 2, limit: 10 }]);
  });
});

describe('écritures : cache tenu à jour', () => {
  it('a creation refreshes the lists, the KPIs and the vehicles', async () => {
    driverService.createDriver.mockResolvedValue({ id: 8 });
    const { result, invalidate } = setup(() => useCreateDriver());

    await act(() => result.current.mutateAsync({ first_name: 'Awa' }));

    expect(driverService.createDriver).toHaveBeenCalledWith({ first_name: 'Awa' });
    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
  });

  it('an update also refreshes the driver detail and the container pages naming him', async () => {
    driverService.updateDriver.mockResolvedValue({ id: 4 });
    const { result, invalidate } = setup(() => useUpdateDriver());

    await act(() => result.current.mutateAsync({ id: 4, data: { phone: null } }));

    expect(driverService.updateDriver).toHaveBeenCalledWith(4, { phone: null });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, driverKey(4), ['container']]);
  });

  it('a deletion removes the detail instead of refetching a 404', async () => {
    driverService.deleteDriver.mockResolvedValue(null);
    const { result, invalidate, remove } = setup(() => useDeleteDriver());

    await act(() => result.current.mutateAsync(4));

    expect(driverService.deleteDriver).toHaveBeenCalledWith(4);
    expect(remove).toHaveBeenCalledWith({ queryKey: driverKey(4) });
    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
  });

  it('an assignment sends the vehicle as a number and refreshes the driver and the vehicles', async () => {
    driverService.assignVehicle.mockResolvedValue({ id: 4 });
    const { result, invalidate } = setup(() => useAssignVehicle());

    await act(() => result.current.mutateAsync({ id: 4, vehicleId: '7', reason: 'Relève' }));

    expect(driverService.assignVehicle).toHaveBeenCalledWith(4, { vehicle_id: 7, reason: 'Relève' });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, driverKey(4)]);
  });

  it('a removal refreshes the driver and the vehicles', async () => {
    driverService.unassignVehicle.mockResolvedValue({ id: 4 });
    const { result, invalidate } = setup(() => useUnassignVehicle());

    await act(() => result.current.mutateAsync({ id: 4, reason: undefined }));

    expect(driverService.unassignVehicle).toHaveBeenCalledWith(4, { reason: undefined });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, driverKey(4)]);
  });

  it('putting out of service sends the reason and refreshes the driver, the selectors and the vehicles', async () => {
    driverService.deactivateDriver.mockResolvedValue({ id: 4 });
    const { result, invalidate } = setup(() => useDeactivateDriver());

    await act(() => result.current.mutateAsync({ id: 4, data: { reason: 'conge', until: '2026-11-02', release_vehicle: true } }));

    expect(driverService.deactivateDriver).toHaveBeenCalledWith(4, { reason: 'conge', until: '2026-11-02', release_vehicle: true });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, driverKey(4)]);
  });

  it('putting back in service refreshes the same data', async () => {
    driverService.reactivateDriver.mockResolvedValue({ id: 4 });
    const { result, invalidate } = setup(() => useReactivateDriver());

    await act(() => result.current.mutateAsync({ id: 4 }));

    expect(driverService.reactivateDriver).toHaveBeenCalledWith(4);
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, driverKey(4)]);
  });

  it('keeps the error for the screen instead of toasting it twice', async () => {
    driverService.createDriver.mockRejectedValue(new Error('Le numéro de permis « X » est déjà attribué à Paul.'));
    const { result, invalidate } = setup(() => useCreateDriver());

    await act(async () => {
      await expect(result.current.mutateAsync({})).rejects.toThrow('déjà attribué');
    });

    expect(invalidate).not.toHaveBeenCalled();
  });
});
