import { afterEach, describe, expect, it, vi } from 'vitest';
import { dashboardHref, rememberDashboardSearch } from '../dashboardReturn';

afterEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('retour au tableau de bord', () => {
  it('leads to the bare dashboard by default', () => {
    expect(dashboardHref()).toBe('/dashboard');
  });

  it('keeps the period last chosen on the dashboard, for this tab only', () => {
    rememberDashboardSearch('?periode=perso&du=2026-09-01&au=2026-09-30');
    expect(dashboardHref()).toBe('/dashboard?periode=perso&du=2026-09-01&au=2026-09-30');

    rememberDashboardSearch('');
    expect(dashboardHref()).toBe('/dashboard');
  });

  it('keeps only the period parameters, never anything else written in the address', () => {
    rememberDashboardSearch('?periode=90&next=https://evil.example&x=1');
    expect(dashboardHref()).toBe('/dashboard?periode=90');
  });

  it('still works when the browser refuses the storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => rememberDashboardSearch('?periode=7')).not.toThrow();
    expect(dashboardHref()).toBe('/dashboard');
  });
});
