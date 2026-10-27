import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { DASHBOARD_KEY, NOTIFICATIONS_KEY, createQueryClient } from '../queryClient';
import { dashboardFreshness } from '../utils/dashboard';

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

  it('refreshes the dashboard after a write, asking the server for a fresh computation (its cache lasts 5 minutes)', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    dashboardFreshness.take('overview');
    expect(dashboardFreshness.take('overview')).toBe(false);

    await run(queryClient, { mutationFn: async () => ({ id: 12 }) });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: DASHBOARD_KEY });
    expect(dashboardFreshness.take('overview')).toBe(true);
    expect(dashboardFreshness.take('overview')).toBe(false);
  });

  it('leaves them alone after a failed write, or a write of the read state itself', async () => {
    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await run(queryClient, { mutationFn: async () => Promise.reject(new Error('refusé')) }).catch(() => {});
    await run(queryClient, { mutationFn: async () => ({}), meta: { notifications: true } });
    // Un export (« Mes téléchargements ») n'écrit aucune donnée métier.
    await run(queryClient, { mutationFn: async () => ({}), meta: { readOnly: true } });

    expect(invalidate).not.toHaveBeenCalled();
  });
});
