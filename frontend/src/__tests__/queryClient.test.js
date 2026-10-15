import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { NOTIFICATIONS_KEY, createQueryClient } from '../queryClient';

function run(queryClient, options) {
  return new MutationObserver(queryClient, options).mutate();
}

describe('createQueryClient', () => {
  it('recomputes the notifications after any successful write elsewhere in the app', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await run(queryClient, { mutationFn: async () => ({ id: 12 }) });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: NOTIFICATIONS_KEY });
  });

  it('leaves them alone after a failed write, or a write of the read state itself', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await run(queryClient, { mutationFn: async () => Promise.reject(new Error('refusé')) }).catch(() => {});
    await run(queryClient, { mutationFn: async () => ({}), meta: { notifications: true } });

    expect(invalidate).not.toHaveBeenCalled();
  });
});
