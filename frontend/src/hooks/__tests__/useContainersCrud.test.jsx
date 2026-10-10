import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useContainer, useContainerMovements, useContainers, useCreateContainer, useDeleteContainer, useUpdateContainer } from '../useContainers';

const { containerService, showToast } = vi.hoisted(() => ({
  containerService: {
    getContainers: vi.fn(),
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
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate };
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
});

describe('mutations — cache des stats et message', () => {
  it('create refreshes the lists and every booking stats, then confirms', async () => {
    containerService.createContainer.mockResolvedValue({ id: 5 });
    const { result, invalidate } = setup(() => useCreateContainer());

    await act(() => result.current.mutateAsync({ container_number: 'TEST0000001' }));

    expect(invalidatedKeys(invalidate)).toEqual([['containers'], ['booking-stats']]);
    expect(showToast).toHaveBeenCalledWith('Conteneur créé avec succès.', 'success');
  });

  it('create shows the API reason on failure (e.g. duplicate number)', async () => {
    containerService.createContainer.mockRejectedValue(new Error('Le numéro de conteneur "TEST0000001" est déjà utilisé.'));
    const { result, invalidate } = setup(() => useCreateContainer());

    await act(() => result.current.mutateAsync({}).catch(() => {}));

    expect(invalidate).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Le numéro de conteneur "TEST0000001" est déjà utilisé.', 'error');
  });

  it('update also refreshes the container detail', async () => {
    containerService.updateContainer.mockResolvedValue({ id: 5 });
    const { result, invalidate } = setup(() => useUpdateContainer());

    await act(() => result.current.mutateAsync({ id: 5, data: { state: 'VIDE' } }));

    expect(containerService.updateContainer).toHaveBeenCalledWith(5, { state: 'VIDE' });
    expect(invalidatedKeys(invalidate)).toEqual([['containers'], ['booking-stats'], ['container', 5]]);
    expect(showToast).toHaveBeenCalledWith('Conteneur mis à jour avec succès.', 'success');
  });

  it('update and delete fall back to a French message', async () => {
    containerService.updateContainer.mockRejectedValue(new Error(''));
    containerService.deleteContainer.mockRejectedValue(new Error(''));
    const { result: update } = setup(() => useUpdateContainer());
    const { result: remove } = setup(() => useDeleteContainer());

    await act(() => update.current.mutateAsync({ id: 5, data: {} }).catch(() => {}));
    await act(() => remove.current.mutateAsync(5).catch(() => {}));

    expect(showToast.mock.calls).toEqual([
      ['Impossible de mettre à jour le conteneur.', 'error'],
      ['Impossible de supprimer le conteneur.', 'error'],
    ]);
  });

  it('delete refreshes the lists and the stats', async () => {
    containerService.deleteContainer.mockResolvedValue(null);
    const { result, invalidate } = setup(() => useDeleteContainer());

    await act(() => result.current.mutateAsync(5));

    expect(invalidatedKeys(invalidate)).toEqual([['containers'], ['booking-stats']]);
    expect(showToast).toHaveBeenCalledWith('Conteneur supprimé avec succès.', 'success');
  });
});
