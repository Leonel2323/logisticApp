import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATIONS_KEY, useNotifications } from '../useNotifications';
import { createQueryClient } from '../../queryClient';

const h = vi.hoisted(() => ({
  getNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));
vi.mock('../../services/notificationService', () => ({
  getNotifications: h.getNotifications,
  markNotificationsRead: h.markNotificationsRead,
  markAllNotificationsRead: h.markAllNotificationsRead,
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const item = (id, read = false) => ({
  id,
  type: 'booking_retard',
  category: 'bookings',
  severity: 'warning',
  title: id,
  message: '',
  link: { to: '/', label: 'Voir' },
  date: '2026-10-01',
  count: 1,
  read,
  read_at: read ? '2026-10-15T09:00:00.000Z' : null,
});
const state = (items) => ({ notifications: items, unread_count: items.filter((n) => !n.read).length, incomplete: false, generated_at: '2026-10-15T10:00:00.000Z' });

/** Promesse contrôlée : la réponse du serveur arrive quand le test le décide. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useNotifications(), { wrapper });
  return { result, queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  h.useAuth.mockReturnValue({ user: { id: 4 } });
});

describe('useNotifications — lecture', () => {
  it('loads the notifications and the read state kept by the server', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2', true)]));
    const { result, queryClient } = setup();

    await waitFor(() => expect(result.current.notifications).toHaveLength(2));
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.generatedAt).toBe('2026-10-15T10:00:00.000Z');
    expect(queryClient.getQueryData(NOTIFICATIONS_KEY)).toBeDefined();
  });

  it('does not ask the server without a session', () => {
    h.useAuth.mockReturnValue({ user: null });
    const { result } = setup();

    expect(h.getNotifications).not.toHaveBeenCalled();
    expect(result.current.unreadCount).toBe(0);
  });
});

describe('useNotifications — écriture', () => {
  it('shows a read at once, then keeps the server answer', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2')]));
    const answer = deferred();
    h.markNotificationsRead.mockReturnValue(answer.promise);
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(2));

    act(() => result.current.markRead('a:1'));
    await waitFor(() => expect(result.current.unreadCount).toBe(1));
    expect(result.current.notifications[0]).toMatchObject({ id: 'a:1', read: true });
    expect(result.current.isSaving).toBe(true);
    expect(h.markNotificationsRead).toHaveBeenCalledWith(['a:1']);

    await act(async () => answer.resolve(state([item('a:1', true), item('b:2')])));
    await waitFor(() => expect(result.current.isSaving).toBe(false));
    expect(result.current.notifications[0].read_at).toBe('2026-10-15T09:00:00.000Z');
  });

  it('undoes the change and explains when the server refuses', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1')]));
    h.markAllNotificationsRead.mockRejectedValue(new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.'));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(1));

    act(() => result.current.markAllRead());

    await waitFor(() => expect(h.showToast).toHaveBeenCalledWith('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.', 'error'));
    expect(result.current.unreadCount).toBe(1);
  });

  it('offers no way back to unread: a read notification stays read', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1', true)]));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(0));

    expect(result.current.markUnread).toBeUndefined();
  });

  it('never lets an older answer erase a change made since', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2')]));
    const first = deferred();
    h.markNotificationsRead.mockReturnValueOnce(first.promise).mockResolvedValueOnce(state([item('a:1', true), item('b:2', true)]));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(2));

    act(() => result.current.markRead('a:1'));
    act(() => result.current.markRead('b:2'));
    await waitFor(() => expect(result.current.unreadCount).toBe(0));
    // La première réponse, partielle et en retard, arrive après la seconde.
    await act(async () => first.resolve(state([item('a:1', true), item('b:2')])));

    await waitFor(() => expect(result.current.isSaving).toBe(false));
    expect(result.current.unreadCount).toBe(0);
  });

  it('does not recompute the notifications after its own writes (the answer is the new state)', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1')]));
    h.markNotificationsRead.mockResolvedValue(state([item('a:1', true)]));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(1));

    act(() => result.current.markRead('a:1'));
    await waitFor(() => expect(result.current.isSaving).toBe(false));

    expect(h.getNotifications).toHaveBeenCalledTimes(1);
  });
});

describe('useNotifications — reprise de l’étape 1', () => {
  it('sends once the reads kept by this browser, still shown, then forgets them locally', async () => {
    window.localStorage.setItem('sobro.notifications.lues.4', JSON.stringify(['a:1', 'disparue:9']));
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2')]));
    h.markNotificationsRead.mockResolvedValue(state([item('a:1', true), item('b:2')]));
    setup();

    await waitFor(() => expect(h.markNotificationsRead).toHaveBeenCalledWith(['a:1']));
    await waitFor(() => expect(window.localStorage.getItem('sobro.notifications.lues.4')).toBeNull());
    expect(h.markNotificationsRead).toHaveBeenCalledTimes(1);
  });

  it('keeps them for a later try, without bothering the user, when the server is unreachable', async () => {
    window.localStorage.setItem('sobro.notifications.lues.4', JSON.stringify(['a:1']));
    h.getNotifications.mockResolvedValue(state([item('a:1')]));
    h.markNotificationsRead.mockRejectedValue(new Error('hors ligne'));
    setup();

    await waitFor(() => expect(h.markNotificationsRead).toHaveBeenCalled());
    expect(h.showToast).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('sobro.notifications.lues.4')).not.toBeNull();
  });

  it('clears an obsolete local list without calling the server', async () => {
    window.localStorage.setItem('sobro.notifications.lues.4', JSON.stringify(['disparue:9']));
    h.getNotifications.mockResolvedValue(state([item('a:1')]));
    setup();

    await waitFor(() => expect(window.localStorage.getItem('sobro.notifications.lues.4')).toBeNull());
    expect(h.markNotificationsRead).not.toHaveBeenCalled();
  });
});

describe('useNotifications — échec d’un changement ancien', () => {
  it('rereads the real state instead of erasing a newer change', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2')]));
    const first = deferred();
    h.markNotificationsRead.mockReturnValueOnce(first.promise).mockResolvedValueOnce(state([item('a:1'), item('b:2', true)]));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(2));

    act(() => result.current.markRead('a:1'));
    act(() => result.current.markRead('b:2'));
    // useMutation ne suit que le dernier appel : on attend les deux envois réels.
    await waitFor(() => expect(h.markNotificationsRead).toHaveBeenCalledTimes(2));
    h.getNotifications.mockResolvedValue(state([item('a:1'), item('b:2', true)]));
    await act(async () => first.reject(new Error('Impossible de joindre le serveur.')));

    await waitFor(() => expect(h.getNotifications).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.notifications.map((n) => n.read)).toEqual([false, true]));
    expect(h.showToast).toHaveBeenCalledWith('Impossible de joindre le serveur.', 'error');
  });
});

describe('useNotifications — message d’échec', () => {
  it('explains a server-side failure in words, not with the generic server text', async () => {
    h.getNotifications.mockResolvedValue(state([item('a:1')]));
    h.markAllNotificationsRead.mockRejectedValue(Object.assign(new Error('Erreur interne du serveur.'), { status: 500 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.unreadCount).toBe(1));

    act(() => result.current.markAllRead());

    await waitFor(() =>
      expect(h.showToast).toHaveBeenCalledWith('L’état des notifications n’a pas pu être enregistré. Réessayez dans un instant.', 'error')
    );
  });
});
