import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useClientSearch } from '../useClientSearch';
import { useDebouncedValue } from '../useDebouncedValue';

const clientService = vi.hoisted(() => ({ getClients: vi.fn(), getClientById: vi.fn() }));
vi.mock('../../services/clientService', () => clientService);

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return renderHook(hook, { wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  clientService.getClients.mockResolvedValue({
    clients: [{ id: 7, name: 'PULLMAN TRANSIT', code: 'CLI0007' }],
    pagination: { page: 1, limit: 10, total: 1 },
  });
});

describe('useDebouncedValue', () => {
  it('waits for a pause before returning the new value', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 250), { initialProps: { value: 'a' } });

    rerender({ value: 'ab' });
    expect(result.current).toBe('a');
    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe('ab');
    vi.useRealTimers();
  });
});

describe('useClientSearch', () => {
  it('searches on the server (10 results) and maps clients to options with their code', async () => {
    const { result } = setup(() => useClientSearch(''));

    await waitFor(() => expect(result.current.options).toEqual([{ value: '7', label: 'PULLMAN TRANSIT', hint: 'CLI0007' }]));
    expect(clientService.getClients).toHaveBeenCalledWith({ limit: 10 });

    act(() => result.current.onSearch('  pull '));
    await waitFor(() => expect(clientService.getClients).toHaveBeenLastCalledWith({ search: 'pull', limit: 10 }));
  });

  it('is loading as soon as the user types, before the debounced request (no stale choice)', async () => {
    const { result } = setup(() => useClientSearch(''));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.onSearch('pul'));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it('gives the label of the selected client, even when it is not in the results', async () => {
    clientService.getClientById.mockResolvedValue({ id: 42, name: 'SOCAMAR', code: 'CLI0042' });
    const { result } = setup(() => useClientSearch('42'));

    await waitFor(() => expect(result.current.selectedLabel).toBe('SOCAMAR'));
    expect(clientService.getClientById).toHaveBeenCalledWith('42');
  });

  it('does not load a client when nothing is selected', () => {
    setup(() => useClientSearch(''));

    expect(clientService.getClientById).not.toHaveBeenCalled();
  });
});
