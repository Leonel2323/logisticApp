import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCancelContainerExit, useExitContainer, useMarkContainerTreated, useReturnContainer } from '../useContainers';

const { exitContainer, markContainerTreated, returnContainer, cancelContainerExit, showToast } = vi.hoisted(() => ({
  exitContainer: vi.fn(),
  markContainerTreated: vi.fn(),
  returnContainer: vi.fn(),
  cancelContainerExit: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/containerService', () => ({ exitContainer, markContainerTreated, returnContainer, cancelContainerExit }));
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

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  queryClient.setQueryData(STATS_KEY, STATS);
  queryClient.setQueryData(LIST_KEY, LIST);
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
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

const EXIT = { vehicle_id: 4, driver_id: 12, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', processed: true };
const VARIABLES = { id: 7, data: EXIT, bookingId: '101', type: '40FT' };
const keysOf = (spy) => spy.mock.calls.map(([arg]) => arg.queryKey);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useExitContainer — sortie qui termine le traitement', () => {
  it('updates the stats and the list before the server answers', async () => {
    const server = deferred();
    exitContainer.mockReturnValue(server.promise);
    const { queryClient, result } = setup(() => useExitContainer());

    act(() => result.current.mutate(VARIABLES));

    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY).total.qte_enl).toBe(2));
    expect(queryClient.getQueryData(STATS_KEY).booking.status).toBe('cloture');
    expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(true);
    expect(exitContainer).toHaveBeenCalledWith(7, EXIT);

    await act(async () => server.resolve({ container: { id: 7 }, exit_document: { id: 1 } }));
  });

  it('restores the previous values when the server refuses, and toasts the refusal', async () => {
    const server = deferred();
    exitContainer.mockReturnValue(server.promise);
    const { queryClient, result } = setup(() => useExitContainer());

    act(() => result.current.mutate(VARIABLES));
    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY).total.qte_enl).toBe(2));

    await act(async () => server.reject(new Error('Ce conteneur est déjà sorti.')));

    await waitFor(() => expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS));
    expect(queryClient.getQueryData(LIST_KEY)).toEqual(LIST);
    expect(showToast).toHaveBeenCalledWith('Ce conteneur est déjà sorti.', 'error');
  });

  it('lets the dialog show the refusal itself (no duplicate toast)', async () => {
    exitContainer.mockRejectedValue(new Error('Le véhicule TRSRLT0018 est déjà en mission.'));
    const { queryClient, result } = setup(() => useExitContainer());

    await expect(act(async () => result.current.mutateAsync({ ...VARIABLES, inlineError: true }))).rejects.toThrow('déjà en mission');

    expect(showToast).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
  });

  it('refetches from the server once settled: lists, booking, container, its slips, and the vehicles', async () => {
    exitContainer.mockResolvedValue({ container: { id: 7 }, exit_document: { id: 1 } });
    const { queryClient, result } = setup(() => useExitContainer());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync(VARIABLES));

    expect(keysOf(invalidate)).toEqual([
      ['containers'], ['booking-stats'], ['booking'], ['bookings'], ['client'], ['booking-list-stats'], ['container-list-stats'],
      ['container', '7'],
      ['container', '7', 'exit-documents'],
      ['vehicles'], ['vehicle-stats'], ['vehicle'], ['drivers'], ['driver-stats'], ['driver'],
    ]);
  });

  it('returns the container and its exit slip to the dialog', async () => {
    const answer = { container: { id: 7 }, exit_document: { id: 1, document_number: 'BS-2026-000012' } };
    exitContainer.mockResolvedValue(answer);
    const { result } = setup(() => useExitContainer());

    await expect(act(async () => result.current.mutateAsync(VARIABLES))).resolves.toEqual(answer);
  });
});

describe('useExitContainer — sortie qui laisse le conteneur en cours', () => {
  it('does not touch the stats or the list (the container is not processed yet)', async () => {
    const server = deferred();
    exitContainer.mockReturnValue(server.promise);
    const { queryClient, result } = setup(() => useExitContainer());

    act(() => result.current.mutate({ ...VARIABLES, data: { ...EXIT, processed: false } }));

    await waitFor(() => expect(exitContainer).toHaveBeenCalled());
    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
    expect(queryClient.getQueryData(LIST_KEY)).toEqual(LIST);
    await act(async () => server.resolve({ container: { id: 7 }, exit_document: { id: 1 } }));
  });

  it('still refetches the slips and the vehicles', async () => {
    exitContainer.mockResolvedValue({ container: { id: 7 }, exit_document: { id: 1 } });
    const { queryClient, result } = setup(() => useExitContainer());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync({ ...VARIABLES, data: { ...EXIT, processed: false } }));

    expect(keysOf(invalidate)).toContainEqual(['container', '7', 'exit-documents']);
    expect(keysOf(invalidate)).toContainEqual(['vehicles']);
  });

  it('works without stats to update (other pages)', async () => {
    exitContainer.mockResolvedValue({ container: { id: 7 }, exit_document: { id: 1 } });
    const { queryClient, result } = setup(() => useExitContainer());

    await act(async () => result.current.mutateAsync({ id: 7, data: EXIT }));

    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
  });
});

describe('useMarkContainerTreated', () => {
  it('updates the list and the booking stats on success, with a translated toast', async () => {
    markContainerTreated.mockResolvedValue({ id: 7, status: 'traite' });
    const { queryClient, result } = setup(() => useMarkContainerTreated());

    await act(async () => result.current.mutateAsync({ id: 7, bookingId: '101', type: '40FT' }));

    expect(markContainerTreated).toHaveBeenCalledWith(7);
    expect(queryClient.getQueryData(STATS_KEY).total.qte_enl).toBe(2);
    expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(true);
    expect(showToast).toHaveBeenCalledWith('Conteneur marqué comme traité.', 'success');
  });

  it('leaves everything as it was when the server refuses', async () => {
    markContainerTreated.mockRejectedValue(new Error('Seul un conteneur sorti peut être marqué comme traité.'));
    const { queryClient, result } = setup(() => useMarkContainerTreated());

    await expect(act(async () => result.current.mutateAsync({ id: 7, bookingId: '101', type: '40FT' }))).rejects.toThrow('Seul un conteneur sorti');

    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
    expect(queryClient.getQueryData(LIST_KEY)).toEqual(LIST);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('useReturnContainer', () => {
  it('records the return, then refreshes the container, the lists and the vehicles', async () => {
    returnContainer.mockResolvedValue({ id: 7 });
    const { queryClient, result } = setup(() => useReturnContainer());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync({ id: 7, data: {} }));

    expect(returnContainer).toHaveBeenCalledWith(7, {});
    expect(showToast).toHaveBeenCalledWith('Entrée sur le parc validée.', 'success');
    expect(keysOf(invalidate)).toContainEqual(['container', '7']);
    expect(keysOf(invalidate)).toContainEqual(['vehicles']);
  });
});

describe('useCancelContainerExit', () => {
  it('cancels the exit with its reason, then refreshes the slips and the vehicles', async () => {
    cancelContainerExit.mockResolvedValue({ id: 7 });
    const { queryClient, result } = setup(() => useCancelContainerExit());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync({ id: 7, reason: 'Sortie saisie par erreur' }));

    expect(cancelContainerExit).toHaveBeenCalledWith(7, 'Sortie saisie par erreur');
    expect(showToast).toHaveBeenCalledWith('Sortie annulée : le conteneur est de nouveau sur le parc.', 'success');
    expect(keysOf(invalidate)).toContainEqual(['container', '7', 'exit-documents']);
    expect(keysOf(invalidate)).toContainEqual(['vehicles']);
  });
});
