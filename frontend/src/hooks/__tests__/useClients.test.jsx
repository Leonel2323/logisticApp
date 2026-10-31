import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useClient, useClientListStats, useClientOptions, useClients, useCreateClient, useDeleteClient, useUpdateClient } from '../useClients';

const clientService = vi.hoisted(() => ({
  getClients: vi.fn(),
  getClientListStats: vi.fn(),
  getClientOptions: vi.fn(),
  getClientById: vi.fn(),
  createClient: vi.fn(),
  updateClient: vi.fn(),
  deleteClient: vi.fn(),
}));

vi.mock('../../services/clientService', () => clientService);

function setup(hook) {
  // Pas de délai entre les tentatives : on teste le nombre d'essais, pas l'attente.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const remove = vi.spyOn(queryClient, 'removeQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate, remove, queryClient };
}

const notFound = () => Object.assign(new Error('Client introuvable.'), { status: 404 });
const serverError = () => Object.assign(new Error('Erreur interne du serveur.'), { status: 500 });
const conflict = (message) => Object.assign(new Error(message), { status: 409 });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requêtes', () => {
  it('useClients passes the filters to the API and returns the page', async () => {
    const page = { clients: [{ id: 7, code: 'CLI0007' }], pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } };
    clientService.getClients.mockResolvedValue(page);
    const { result } = setup(() => useClients({ page: 2, type: 'client', search: 'PULL' }));

    await waitFor(() => expect(result.current.data).toEqual(page));
    expect(clientService.getClients).toHaveBeenCalledWith({ page: 2, type: 'client', search: 'PULL' });
  });

  it('useClients keeps the previous page on screen while the next one loads', async () => {
    const page1 = { clients: [{ id: 1 }], pagination: { page: 1 } };
    const page2 = { clients: [{ id: 2 }], pagination: { page: 2 } };
    let resolvePage2;
    clientService.getClients
      .mockResolvedValueOnce(page1)
      .mockReturnValueOnce(new Promise((resolve) => { resolvePage2 = resolve; }));
    const queryClient = new QueryClient();
    const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ filters }) => useClients(filters), { wrapper, initialProps: { filters: { page: 1 } } });
    await waitFor(() => expect(result.current.data).toEqual(page1));

    rerender({ filters: { page: 2 } });

    // Pas de tableau vide ni de loader plein écran entre deux pages.
    expect(result.current.data).toEqual(page1);
    expect(result.current.isPlaceholderData).toBe(true);
    await act(async () => resolvePage2(page2));
    await waitFor(() => expect(result.current.data).toEqual(page2));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it('useClientOptions loads the dropdown list under the clients key', async () => {
    clientService.getClientOptions.mockResolvedValue([{ id: 7, name: 'PULLMAN' }]);
    const { result, queryClient } = setup(() => useClientOptions());

    await waitFor(() => expect(result.current.data).toEqual([{ id: 7, name: 'PULLMAN' }]));
    // Sous ['clients'] : toute mutation de client rafraîchit aussi les listes déroulantes.
    expect(queryClient.getQueryCache().find({ queryKey: ['clients', 'options'] })).toBeDefined();
  });

  it('useClient does not query without an id', () => {
    const { result } = setup(() => useClient(undefined));

    expect(result.current.fetchStatus).toBe('idle');
    expect(clientService.getClientById).not.toHaveBeenCalled();
  });

  it('useClient loads the client detail', async () => {
    clientService.getClientById.mockResolvedValue({ id: 7, bookings_count: 2 });
    const { result } = setup(() => useClient('7'));

    await waitFor(() => expect(result.current.data).toEqual({ id: 7, bookings_count: 2 }));
    expect(clientService.getClientById).toHaveBeenCalledWith('7');
  });

  it('a 404 is shown at once: no retry', async () => {
    clientService.getClientById.mockRejectedValue(notFound());
    const { result } = setup(() => useClient('999'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error.message).toBe('Client introuvable.');
    expect(clientService.getClientById).toHaveBeenCalledTimes(1);
  });

  it('other errors are retried (3 retries)', async () => {
    clientService.getClientById.mockRejectedValue(serverError());
    const { result } = setup(() => useClient('7'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(clientService.getClientById).toHaveBeenCalledTimes(4);
  });
});

describe('clés de cache — id texte (URL) ou nombre (API)', () => {
  it('forgets the detail opened from the URL ("7") when deleting with the numeric id (7)', async () => {
    clientService.getClientById.mockResolvedValue({ id: 7 });
    clientService.deleteClient.mockResolvedValue(undefined);
    const { result, queryClient } = setup(() => ({ detail: useClient('7'), remove: useDeleteClient() }));
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));

    await act(() => result.current.remove.mutateAsync(7));

    expect(queryClient.getQueryCache().find({ queryKey: ['client', '7'] })).toBeUndefined();
  });

  it('refreshes the detail opened from the URL when updating with the numeric id', async () => {
    clientService.updateClient.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateClient());

    await act(() => result.current.mutateAsync({ id: 7, data: { city: 'Douala' } }));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['client', '7'] });
  });

  it('refreshes the billing that shows the client (files, invoice preview, invoices)', async () => {
    clientService.updateClient.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateClient());

    await act(() => result.current.mutateAsync({ id: 7, data: { niu: 'M012345678901A' } }));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['billing-files'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['invoices'] });
  });
});

describe('mutations — invalidation du cache', () => {
  it('create refreshes the lists (pages and dropdowns)', async () => {
    clientService.createClient.mockResolvedValue({ id: 9, code: 'CLI0009' });
    const { result, invalidate } = setup(() => useCreateClient());

    const created = await act(() => result.current.mutateAsync({ name: 'PULLMAN' }));

    expect(created).toEqual({ id: 9, code: 'CLI0009' });
    expect(clientService.createClient).toHaveBeenCalledWith({ name: 'PULLMAN' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['clients'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['client-list-stats'] });
  });

  it('create exposes the backend message on failure, without invalidating', async () => {
    clientService.createClient.mockRejectedValue(conflict('Le nom de client "PULLMAN" est déjà utilisé.'));
    const { result, invalidate } = setup(() => useCreateClient());

    await act(() => result.current.mutateAsync({ name: 'PULLMAN' }).catch(() => {}));

    await waitFor(() => expect(result.current.error?.message).toBe('Le nom de client "PULLMAN" est déjà utilisé.'));
    expect(result.current.error.status).toBe(409);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('update refreshes the lists and the detail of this client, and the billing that shows it', async () => {
    clientService.updateClient.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateClient());

    await act(() => result.current.mutateAsync({ id: '7', data: { city: 'Douala' } }));

    expect(clientService.updateClient).toHaveBeenCalledWith('7', { city: 'Douala' });
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      ['clients'],
      ['client-list-stats'],
      ['client', '7'],
      ['billing-files'],
      ['invoices'],
    ]);
  });

  it('delete refreshes the lists and forgets the deleted detail, and not on failure', async () => {
    clientService.deleteClient.mockRejectedValueOnce(conflict('Impossible de supprimer le client "PULLMAN" : 3 booking(s) associé(s).'));
    const { result, invalidate, remove } = setup(() => useDeleteClient());

    await act(() => result.current.mutateAsync('7').catch(() => {}));
    expect(invalidate).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();

    clientService.deleteClient.mockResolvedValueOnce(undefined);
    await act(() => result.current.mutateAsync('7'));
    // Le détail n'est pas invalidé (il serait rechargé → 404) mais retiré du cache.
    expect(remove).toHaveBeenCalledWith({ queryKey: ['client', '7'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['clients'] });
  });
});

describe('useClientListStats', () => {
  it('reads the cards counters (by type) under a shared key', async () => {
    const stats = { total: 2, by_type: { intermediaire: 1, imp_exp: 1, hinterland: 0, particulier: 0 } };
    clientService.getClientListStats.mockResolvedValue(stats);
    const { result } = setup(() => useClientListStats());

    await waitFor(() => expect(result.current.data).toEqual(stats));
    expect(clientService.getClientListStats).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['update', () => useUpdateClient(), { id: '7', data: { type: 'particulier' } }, 'updateClient'],
    ['delete', () => useDeleteClient(), 7, 'deleteClient'],
  ])('%s refreshes the cards counters (a type may change)', async (_name, hook, variables, method) => {
    clientService[method].mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(hook);

    await act(() => result.current.mutateAsync(variables));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['client-list-stats'] });
  });
});
