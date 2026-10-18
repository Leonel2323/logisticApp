import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCreateUser, useResetUserPassword, useUpdateUser, useUserStats, useUsers } from '../useUsers';

const { userService, refreshUser, showToast } = vi.hoisted(() => ({
  userService: { getUsers: vi.fn(), getUserStats: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), resetUserPassword: vi.fn() },
  refreshUser: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/userService', () => userService);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 }, refreshUser }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useUsers', () => {
  it('loads the accounts with the filters', async () => {
    userService.getUsers.mockResolvedValue({ users: [{ id: 7 }], pagination: { total: 1 } });
    const { result } = setup(() => useUsers({ role: 'viewer', page: 1 }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(userService.getUsers).toHaveBeenCalledWith({ role: 'viewer', page: 1 });
  });

  it('loads the counters of the cards', async () => {
    userService.getUserStats.mockResolvedValue({ total: 5 });
    const { result } = setup(() => useUserStats());

    await waitFor(() => expect(result.current.data).toEqual({ total: 5 }));
  });
});

describe('mutations', () => {
  it('create refreshes the list and confirms', async () => {
    userService.createUser.mockResolvedValue({ id: 9, full_name: 'Test Exemple' });
    const { result, invalidate } = setup(() => useCreateUser());

    await act(() => result.current.mutateAsync({ full_name: 'Test Exemple' }));

    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([['users'], ['user-stats']]);
    expect(showToast).toHaveBeenCalledWith('Compte « Test Exemple » créé.', 'success');
  });

  it('update confirms with the given message and refreshes the list', async () => {
    userService.updateUser.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateUser());

    await act(() => result.current.mutateAsync({ id: 7, data: { is_active: false }, successMessage: 'Compte désactivé.' }));

    expect(userService.updateUser).toHaveBeenCalledWith(7, { is_active: false });
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([['users'], ['user-stats']]);
    expect(showToast).toHaveBeenCalledWith('Compte désactivé.', 'success');
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it('update of one\'s own account also refreshes the session (name shown in the menu)', async () => {
    userService.updateUser.mockResolvedValue({ id: 1 });
    const { result } = setup(() => useUpdateUser());

    await act(() => result.current.mutateAsync({ id: 1, data: { full_name: 'Nouveau Nom' } }));

    expect(refreshUser).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Compte mis à jour.', 'success');
  });

  it('a refusal shows no toast: the dialog displays the reason', async () => {
    userService.updateUser.mockRejectedValue(new Error("Impossible : c'est le dernier administrateur actif."));
    const { result, invalidate } = setup(() => useUpdateUser());

    await expect(act(() => result.current.mutateAsync({ id: 5, data: { is_active: false } }))).rejects.toThrow('dernier administrateur');
    expect(showToast).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reset password confirms without ever showing the password', async () => {
    userService.resetUserPassword.mockResolvedValue({ id: 7, full_name: 'Test Exemple' });
    const { result, invalidate } = setup(() => useResetUserPassword());

    await act(() => result.current.mutateAsync({ id: 7, temporaryPassword: 'Temporaire-2026' }));

    expect(userService.resetUserPassword).toHaveBeenCalledWith(7, 'Temporaire-2026');
    // Le compte passe en « mot de passe temporaire » : sa ligne et les cartes sont relues.
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([['users'], ['user-stats']]);
    expect(showToast).toHaveBeenCalledWith(
      'Mot de passe réinitialisé : « Test Exemple » devra le changer à sa prochaine connexion.',
      'success'
    );
    expect(JSON.stringify(showToast.mock.calls)).not.toContain('Temporaire-2026');
  });
});
