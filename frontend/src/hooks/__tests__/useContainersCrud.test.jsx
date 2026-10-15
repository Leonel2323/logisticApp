import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  containerKey,
  useContainer,
  useContainerMovements,
  useContainerListStats,
  useContainers,
  useCreateContainer,
  useDeleteContainer,
  useUpdateContainer,
} from '../useContainers';

const { containerService, showToast } = vi.hoisted(() => ({
  containerService: {
    getContainers: vi.fn(),
    getContainerListStats: vi.fn(),
    getContainerById: vi.fn(),
    getContainerMovements: vi.fn(),
    createContainer: vi.fn(),
    updateContainer: vi.fn(),
    deleteContainer: vi.fn(),
  },
  showToast: vi.fn(),
}));

vi.mock('../../services/containerService', () => containerService);
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const remove = vi.spyOn(queryClient, 'removeQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate, remove };
}

const invalidatedKeys = (invalidate) => invalidate.mock.calls.map(([arg]) => arg.queryKey);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requêtes', () => {
  it('useContainers passes the filters to the API', async () => {
    containerService.getContainers.mockResolvedValue({ containers: [] });
    const { result } = setup(() => useContainers({ booking_id: '7' }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(containerService.getContainers).toHaveBeenCalledWith({ booking_id: '7' });
  });

  it('useContainer and useContainerMovements wait for an id', async () => {
    const { result: none } = setup(() => useContainer(null));
    expect(none.current.fetchStatus).toBe('idle');

    containerService.getContainerById.mockResolvedValue({ id: 5 });
    containerService.getContainerMovements.mockResolvedValue([{ id: 1 }]);
    const { result: container } = setup(() => useContainer(5));
    const { result: movements } = setup(() => useContainerMovements(5));

    await waitFor(() => expect(container.current.data).toEqual({ id: 5 }));
    await waitFor(() => expect(movements.current.data).toEqual([{ id: 1 }]));
  });

  it('useContainer does not retry a 404: the « not found » screen shows at once', async () => {
    containerService.getContainerById.mockRejectedValue(Object.assign(new Error('Conteneur introuvable.'), { status: 404 }));
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useContainer('99'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(containerService.getContainerById).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryCache().find({ queryKey: ['container', '99'] })).toBeDefined();
  });
});

// Ce qui dépend d'un conteneur : listes, stats et fiches de booking (statut calculé),
// liste des bookings, fiches clients (statut de leurs bookings).
// Le statut des bookings et les cartes Plein / Vide dépendent des conteneurs.
const DEPENDENTS = [['containers'], ['booking-stats'], ['booking'], ['bookings'], ['client'], ['booking-list-stats'], ['container-list-stats']];

describe('containerKey', () => {
  it('normalizes the id: "7" from the URL and 7 from the API share the cache', () => {
    expect(containerKey(7)).toEqual(['container', '7']);
    expect(containerKey('7')).toEqual(containerKey(7));
  });
});

describe('mutations — cache, sans message (la page choisit le sien)', () => {
  it('create refreshes everything that depends on containers', async () => {
    containerService.createContainer.mockResolvedValue({ id: 5 });
    const { result, invalidate } = setup(() => useCreateContainer());

    await act(() => result.current.mutateAsync({ container_number: 'TEST0000001' }));

    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('create leaves the cache untouched and shows nothing on failure (the form shows why)', async () => {
    containerService.createContainer.mockRejectedValue(new Error('Le numéro de conteneur "TEST0000001" est déjà utilisé.'));
    const { result, invalidate } = setup(() => useCreateContainer());

    await act(() => result.current.mutateAsync({}).catch(() => {}));

    expect(invalidate).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('update also refreshes the container detail, whatever the id type', async () => {
    containerService.updateContainer.mockResolvedValue({ id: 5 });
    const { result, invalidate } = setup(() => useUpdateContainer());

    await act(() => result.current.mutateAsync({ id: 5, data: { state: 'VIDE' } }));

    expect(containerService.updateContainer).toHaveBeenCalledWith(5, { state: 'VIDE' });
    expect(invalidatedKeys(invalidate)).toEqual([...DEPENDENTS, ['container', '5']]);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('delete removes the detail from the cache (reloading it would give a 404)', async () => {
    containerService.deleteContainer.mockResolvedValue(null);
    const { result, invalidate, remove } = setup(() => useDeleteContainer());

    await act(() => result.current.mutateAsync(5));

    expect(remove).toHaveBeenCalledWith({ queryKey: ['container', '5'] });
    expect(invalidatedKeys(invalidate)).toEqual(DEPENDENTS);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('update and delete show nothing on failure either', async () => {
    containerService.updateContainer.mockRejectedValue(new Error(''));
    containerService.deleteContainer.mockRejectedValue(new Error(''));
    const { result: update } = setup(() => useUpdateContainer());
    const { result: remove } = setup(() => useDeleteContainer());

    await act(() => update.current.mutateAsync({ id: 5, data: {} }).catch(() => {}));
    await act(() => remove.current.mutateAsync(5).catch(() => {}));

    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('useContainerListStats', () => {
  it('reads the cards counters (by state) under a shared key', async () => {
    const stats = { total: 5, by_state: { PLEIN: 3, VIDE: 2 }, pending: 1 };
    containerService.getContainerListStats.mockResolvedValue(stats);
    const { result } = setup(() => useContainerListStats());

    await waitFor(() => expect(result.current.data).toEqual(stats));
    expect(containerService.getContainerListStats).toHaveBeenCalledTimes(1);
  });
});
