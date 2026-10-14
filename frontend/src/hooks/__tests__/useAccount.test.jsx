import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChangePassword, useUpdateProfile } from '../useAccount';

const { authService, updateUser, refreshUser, showToast } = vi.hoisted(() => ({
  authService: { updateProfile: vi.fn(), changePassword: vi.fn() },
  updateUser: vi.fn(),
  refreshUser: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/authService', () => authService);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ updateUser, refreshUser }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return renderHook(hook, { wrapper }).result;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useUpdateProfile', () => {
  it('saves the name, updates the session with the server answer and confirms', async () => {
    const fresh = { id: 4, full_name: 'Nouveau Nom', permissions: ['bookings:read'] };
    authService.updateProfile.mockResolvedValue({ data: { data: fresh } });
    const result = setup(() => useUpdateProfile());

    await act(() => result.current.mutateAsync({ full_name: 'Nouveau Nom' }));

    expect(authService.updateProfile).toHaveBeenCalledWith({ full_name: 'Nouveau Nom' });
    expect(updateUser).toHaveBeenCalledWith(fresh);
    expect(showToast).toHaveBeenCalledWith('Profil mis à jour.', 'success');
  });

  it('turns a server refusal into a readable error for the form', async () => {
    authService.updateProfile.mockRejectedValue({ response: { status: 400, data: { error: 'Le nom complet est requis.' } } });
    const result = setup(() => useUpdateProfile());

    await expect(act(() => result.current.mutateAsync({ full_name: '' }))).rejects.toThrow('Le nom complet est requis.');
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe('useChangePassword', () => {
  it('changes the password, reloads the account (lifts the temporary password) and confirms', async () => {
    authService.changePassword.mockResolvedValue({ data: { data: { message: 'Mot de passe modifié.' } } });
    const result = setup(() => useChangePassword());

    await act(() => result.current.mutateAsync({ current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026' }));

    expect(authService.changePassword).toHaveBeenCalledWith({ current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026' });
    expect(refreshUser).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Mot de passe modifié.', 'success');
  });

  it('keeps the server message and status (e.g. wrong current password)', async () => {
    authService.changePassword.mockRejectedValue({ response: { status: 400, data: { error: 'Le mot de passe actuel est incorrect.' } } });
    const result = setup(() => useChangePassword());

    await expect(act(() => result.current.mutateAsync({ current_password: 'x', new_password: 'y' }))).rejects.toMatchObject({
      message: 'Le mot de passe actuel est incorrect.',
      status: 400,
    });
    expect(refreshUser).not.toHaveBeenCalled();
  });
});
