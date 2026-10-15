import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLegacyReadIds, legacyReadIds } from '../notificationReads';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('notificationReads (reprise de l’étape 1)', () => {
  it('reads the ids marked as read in this browser, per account, without duplicates', () => {
    window.localStorage.setItem('sobro.notifications.lues.4', JSON.stringify(['a:1', 'b:2', 'a:1', 42]));

    expect(legacyReadIds(4)).toEqual(['a:1', 'b:2']);
    expect(legacyReadIds(5)).toEqual([]);
    expect(legacyReadIds(null)).toEqual([]);
  });

  it('clears them once taken over by the server', () => {
    window.localStorage.setItem('sobro.notifications.lues.4', JSON.stringify(['a:1']));

    clearLegacyReadIds(4);

    expect(window.localStorage.getItem('sobro.notifications.lues.4')).toBeNull();
  });

  it('survives a corrupted or blocked storage', () => {
    window.localStorage.setItem('sobro.notifications.lues.4', '{pas du json');
    expect(legacyReadIds(4)).toEqual([]);

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(legacyReadIds(4)).toEqual([]);
    expect(() => clearLegacyReadIds(4)).not.toThrow();
  });
});
