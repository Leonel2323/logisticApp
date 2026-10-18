import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VEHICLE_STATS_KEY,
  useAssignDriver,
  useAttachToTractor,
  useCreateVehicle,
  useDeleteVehicle,
  useEndMaintenance,
  useEndMission,
  useStartMaintenance,
  useFreeVehicles,
  useUnassignDriver,
  useUpdateVehicle,
  useVehicle,
  useVehicleMissions,
  useVehicleSearch,
  useVehicleStats,
  useVehicles,
  vehicleKey,
} from '../useVehicles';
import { driverName, useDrivers } from '../useDrivers';

const { vehicleService, driverService } = vi.hoisted(() => ({
  vehicleService: {
    getVehicles: vi.fn(),
    getVehicleStats: vi.fn(),
    getVehicleById: vi.fn(),
    getVehicleMissions: vi.fn(),
    createVehicle: vi.fn(),
    updateVehicle: vi.fn(),
    deleteVehicle: vi.fn(),
    assignDriver: vi.fn(),
    unassignDriver: vi.fn(),
    endMission: vi.fn(),
    startMaintenance: vi.fn(),
    endMaintenance: vi.fn(),
    attachToTractor: vi.fn(),
  },
  driverService: { getDrivers: vi.fn() },
}));

vi.mock('../../services/vehicleService', () => vehicleService);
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
const DEPENDENTS = [['vehicles'], ['vehicle-stats'], ['drivers'], ['driver-stats'], ['driver']];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requêtes', () => {
  it('useVehicles passes the filters to the API', async () => {
    vehicleService.getVehicles.mockResolvedValue({ vehicles: [], pagination: {} });
    const { result } = setup(() => useVehicles({ status: 'maintenance', page: 2 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vehicleService.getVehicles).toHaveBeenCalledWith({ status: 'maintenance', page: 2 });
  });

  it('useVehicleStats reads the KPIs under a shared key', async () => {
    vehicleService.getVehicleStats.mockResolvedValue({ total: 37 });
    const { result, queryClient } = setup(() => useVehicleStats());

    await waitFor(() => expect(result.current.data).toEqual({ total: 37 }));
    expect(queryClient.getQueryData(VEHICLE_STATS_KEY)).toEqual({ total: 37 });
  });

  it('useVehicle and useVehicleMissions wait for an id, then load under the normalized key', async () => {
    const { result: none } = setup(() => useVehicle(null));
    expect(none.current.fetchStatus).toBe('idle');

    vehicleService.getVehicleById.mockResolvedValue({ id: 7 });
    vehicleService.getVehicleMissions.mockResolvedValue({ missions: [] });
    const { result: vehicle, queryClient } = setup(() => useVehicle(7));
    await waitFor(() => expect(vehicle.current.data).toEqual({ id: 7 }));
    expect(queryClient.getQueryData(['vehicle', '7'])).toEqual({ id: 7 });

    const { result: missions } = setup(() => useVehicleMissions('7', { page: 2 }));
    await waitFor(() => expect(missions.current.isSuccess).toBe(true));
    expect(vehicleService.getVehicleMissions).toHaveBeenCalledWith('7', { page: 2 });
  });

  it('useVehicle does not retry a 404', async () => {
    vehicleService.getVehicleById.mockRejectedValue(Object.assign(new Error('Véhicule introuvable.'), { status: 404 }));
    const queryClient = new QueryClient();
    const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useVehicle('99'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(vehicleService.getVehicleById).toHaveBeenCalledTimes(1);
  });

  it('useDrivers loads every driver once', async () => {
    driverService.getDrivers.mockResolvedValue([{ id: 12, first_name: 'Jean', last_name: 'Mbarga' }]);
    const { result } = setup(() => useDrivers());

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(driverName(result.current.data[0])).toBe('Jean Mbarga');
    expect(driverName(null)).toBe('');
  });

  it('useDrivers can wait until it is needed', () => {
    const { result } = setup(() => useDrivers({ enabled: false }));
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('écritures : cache tenu à jour', () => {
  it('a creation refreshes the lists, the KPIs and the drivers', async () => {
    vehicleService.createVehicle.mockResolvedValue({ id: 8 });
    const { result, invalidate } = setup(() => useCreateVehicle());

    await act(() => result.current.mutateAsync({ plate_number: 'TRSRLT0018', type: 'PORTEUR' }));

    expect(vehicleService.createVehicle).toHaveBeenCalledWith({ plate_number: 'TRSRLT0018', type: 'PORTEUR' });
    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
  });

  it('an update also refreshes the vehicle detail and the container detail pages', async () => {
    vehicleService.updateVehicle.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateVehicle());

    await act(() => result.current.mutateAsync({ id: 7, data: { mileage: 1 } }));

    expect(vehicleService.updateVehicle).toHaveBeenCalledWith(7, { mileage: 1 });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, vehicleKey(7), ['container']]);
  });

  it('a deletion removes the detail instead of refetching a 404', async () => {
    vehicleService.deleteVehicle.mockResolvedValue(null);
    const { result, invalidate, remove } = setup(() => useDeleteVehicle());

    await act(() => result.current.mutateAsync(7));

    expect(remove).toHaveBeenCalledWith({ queryKey: ['vehicle', '7'] });
    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
  });

  it('an assignment sends a numeric driver id and the note, then refreshes', async () => {
    vehicleService.assignDriver.mockResolvedValue({ id: 7, driver_id: 12 });
    const { result, invalidate } = setup(() => useAssignDriver());

    await act(() => result.current.mutateAsync({ id: 7, driverId: '12', reason: 'Relève' }));

    expect(vehicleService.assignDriver).toHaveBeenCalledWith(7, { driver_id: 12, reason: 'Relève' });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, vehicleKey(7)]);
  });

  it('an unassignment refreshes the same data', async () => {
    vehicleService.unassignDriver.mockResolvedValue({ id: 7, driver_id: null });
    const { result, invalidate } = setup(() => useUnassignDriver());

    await act(() => result.current.mutateAsync({ id: 7 }));

    expect(vehicleService.unassignDriver).toHaveBeenCalledWith(7, { reason: undefined });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, vehicleKey(7)]);
  });

  it('ending a mission sends the displayed mission and the note, then refreshes the vehicle', async () => {
    vehicleService.endMission.mockResolvedValue({ vehicle: { id: 7 }, mission: { id: 40 } });
    const { result, invalidate } = setup(() => useEndMission());

    await act(() => result.current.mutateAsync({ id: 7, missionId: 40, reason: 'Retour au parc' }));

    expect(vehicleService.endMission).toHaveBeenCalledWith(7, { missionId: 40, reason: 'Retour au parc' });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, vehicleKey(7)]);
  });

  it('starting and ending a maintenance refresh the vehicle', async () => {
    vehicleService.startMaintenance.mockResolvedValue({ id: 7, status: 'maintenance' });
    vehicleService.endMaintenance.mockResolvedValue({ id: 7, status: 'disponible' });
    const start = setup(() => useStartMaintenance());
    const end = setup(() => useEndMaintenance());

    await act(() => start.result.current.mutateAsync({ id: 7, reason: 'Vidange' }));
    await act(() => end.result.current.mutateAsync({ id: 7 }));

    expect(vehicleService.startMaintenance).toHaveBeenCalledWith(7, { reason: 'Vidange' });
    expect(vehicleService.endMaintenance).toHaveBeenCalledWith(7, { reason: undefined });
    expect(invalidatedKeys(start.invalidate)).toEqual([...DEPENDENTS, vehicleKey(7)]);
    expect(invalidatedKeys(end.invalidate)).toEqual([...DEPENDENTS, vehicleKey(7)]);
  });

  it('attaching a former trailer drops its detail (archived) and refreshes the tractor', async () => {
    vehicleService.attachToTractor.mockResolvedValue({ tractor: { id: 4 }, trailer: { id: 7 } });
    const { result, invalidate, remove } = setup(() => useAttachToTractor());

    await act(() => result.current.mutateAsync({ id: 7, tractorId: '4' }));

    expect(vehicleService.attachToTractor).toHaveBeenCalledWith(7, { tractorId: 4, reason: undefined });
    expect(remove).toHaveBeenCalledWith({ queryKey: ['vehicle', '7'] });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, vehicleKey(4)]);
  });

  it('a refused write leaves the cache untouched', async () => {
    vehicleService.assignDriver.mockRejectedValue(Object.assign(new Error('Déjà affecté.'), { status: 409 }));
    const { result, invalidate } = setup(() => useAssignDriver());

    await expect(act(() => result.current.mutateAsync({ id: 7, driverId: '12' }))).rejects.toThrow('Déjà affecté.');
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe('recherche de véhicules (Combobox)', () => {
  it('useVehicleSearch asks the server, 50 results at most, then searches what is typed', async () => {
    vehicleService.getVehicles.mockResolvedValue({ vehicles: [{ id: 7 }], pagination: { total: 37 } });
    const { result } = setup(() => useVehicleSearch());

    await waitFor(() => expect(result.current.vehicles).toEqual([{ id: 7 }]));
    expect(result.current.total).toBe(37);
    expect(vehicleService.getVehicles).toHaveBeenLastCalledWith({ limit: 50 });

    act(() => result.current.onSearch('  lt-00 '));
    expect(result.current.searching).toBe(true);
    await waitFor(() => expect(vehicleService.getVehicles).toHaveBeenLastCalledWith({ limit: 50, search: 'lt-00' }));
  });

  it('useFreeVehicles keeps its fixed filter: vehicles without driver', async () => {
    vehicleService.getVehicles.mockResolvedValue({ vehicles: [], pagination: { total: 0 } });
    const { result } = setup(() => useFreeVehicles());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(vehicleService.getVehicles).toHaveBeenLastCalledWith({ has_driver: false, limit: 50 });
  });
});
