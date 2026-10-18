import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMarkContainerProcessed } from '../useContainers';

const { markContainerProcessed, showToast } = vi.hoisted(() => ({
  markContainerProcessed: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/containerService', () => ({ markContainerProcessed }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const STATS = {
  booking: { id: 101, status: 'en_cours' },
  details: [
    { type: '40FT', qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 },
    { type: '20FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
    { type: '10FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
  ],
  total: { qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 },
  alerts: { is_late: false, is_almost_done: false, is_empty: false },
};
const LIST = { containers: [{ id: 7, type: '40FT', is_processed: false }], pagination: { total: 1 } };
const LIST_KEY = ['containers', { booking_id: '101', limit: 100 }];
const STATS_KEY = ['booking-stats', '101'];

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  queryClient.setQueryData(STATS_KEY, STATS);
  queryClient.setQueryData(LIST_KEY, LIST);
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useMarkContainerProcessed(), { wrapper });
  return { queryClient, result };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const VARIABLES = { id: 7, data: {}, bookingId: '101', type: '40FT' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useMarkContainerProcessed — mise à jour immédiate', () => {
  it('updates the stats and the list before the server answers', async () => {
    const server = deferred();
    markContainerProcessed.mockReturnValue(server.promise);
    const { queryClient, result } = setup();

    act(() => result.current.mutate(VARIABLES));

    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY).total.qte_enl).toBe(2));
    expect(queryClient.getQueryData(STATS_KEY).booking.status).toBe('cloture');
    expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(true);
    expect(markContainerProcessed).toHaveBeenCalledWith(7, {});

    await act(async () => server.resolve({ id: 7, is_processed: true }));
    expect(showToast).toHaveBeenCalledWith('Conteneur marqué comme traité.', 'success');
  });

  it('restores the previous values when the server refuses', async () => {
    const server = deferred();
    markContainerProcessed.mockReturnValue(server.promise);
    const { queryClient, result } = setup();

    act(() => result.current.mutate(VARIABLES));
    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY).total.qte_enl).toBe(2));

    await act(async () => server.reject(new Error('Ce conteneur est déjà marqué comme traité.')));

    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS));
    expect(queryClient.getQueryData(LIST_KEY)).toEqual(LIST);
    expect(showToast).toHaveBeenCalledWith('Ce conteneur est déjà marqué comme traité.', 'error');
  });

  it('refetches from the server once the mutation is settled', async () => {
    markContainerProcessed.mockResolvedValue({ id: 7, is_processed: true });
    const { queryClient, result } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync(VARIABLES));

    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      ['containers'], ['booking-stats'], ['booking'], ['bookings'], ['client'], ['booking-list-stats'], ['container-list-stats'], ['container', '7'],
    ]);
  });

  it('also refreshes the vehicles when a vehicle leaves on the mission', async () => {
    markContainerProcessed.mockResolvedValue({ id: 7, is_processed: true });
    const { queryClient, result } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync({ ...VARIABLES, data: { vehicle_id: 4, driver_id: 12 } }));

    expect(markContainerProcessed).toHaveBeenCalledWith(7, { vehicle_id: 4, driver_id: 12 });
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey).slice(-5)).toEqual([
      ['vehicles'], ['vehicle-stats'], ['vehicle'], ['drivers'], ['driver'],
    ]);
  });

  it('lets the processing dialog show the refusal itself (no duplicate toast)', async () => {
    markContainerProcessed.mockRejectedValue(new Error('Le véhicule TRSRLT0018 est déjà en mission.'));
    const { queryClient, result } = setup();

    await expect(act(async () => result.current.mutateAsync({ ...VARIABLES, inlineError: true }))).rejects.toThrow('déjà en mission');

    expect(showToast).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
  });

  it('still works without stats to update (other pages)', async () => {
    const server = deferred();
    markContainerProcessed.mockReturnValue(server.promise);
    const { queryClient, result } = setup();

    act(() => result.current.mutate({ id: 7, data: {} }));

    await waitFor(() => expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(true));
    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
    await act(async () => server.resolve({ id: 7, is_processed: true }));
  });
});
