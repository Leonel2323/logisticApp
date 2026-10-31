import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreateReceipt, useReverseReceipt } from '../useBilling';

const billingService = vi.hoisted(() => ({ createReceipt: vi.fn(), reverseReceipt: vi.fn() }));
vi.mock('../../services/billingService', () => billingService);

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate };
}

const invalidated = (invalidate) => invalidate.mock.calls.map(([arg]) => arg.queryKey);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('encaissements — rafraîchissements croisés', () => {
  it('a new receipt refreshes the files and the invoices, whose detail shows the payment situation', async () => {
    billingService.createReceipt.mockResolvedValue({ id: 3, number: 'DEB2600002' });
    const { result, invalidate } = setup(() => useCreateReceipt());

    await act(() => result.current.mutateAsync({ fileId: 3, data: { kind: 'provision', amount: 1000 } }));

    expect(billingService.createReceipt).toHaveBeenCalledWith(3, { kind: 'provision', amount: 1000 });
    expect(invalidated(invalidate)).toEqual(expect.arrayContaining([['billing-files'], ['invoices']]));
  });

  it('a reversed receipt refreshes them too', async () => {
    billingService.reverseReceipt.mockResolvedValue({ id: 3, number: 'DEB2600002' });
    const { result, invalidate } = setup(() => useReverseReceipt());

    await act(() => result.current.mutateAsync({ id: 8, reason: 'Saisie en double' }));

    expect(billingService.reverseReceipt).toHaveBeenCalledWith(8, 'Saisie en double');
    expect(invalidated(invalidate)).toEqual(expect.arrayContaining([['billing-files'], ['invoices']]));
  });
});
