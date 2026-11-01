import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { useChangePassword, useUpdateLanguage, useUpdateProfile } from '../useAccount';

const { authService, updateUser, refreshUser, replaceToken, showToast } = vi.hoisted(() => ({
  authService: { updateProfile: vi.fn(), changePassword: vi.fn() },
  updateUser: vi.fn(),
  refreshUser: vi.fn(),
  replaceToken: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/authService', () => authService);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ updateUser, refreshUser, replaceToken }) }));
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
    expect(replaceToken).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Mot de passe modifié.', 'success');
  });

  it('keeps this session with the new token (the older sessions are closed by the server) before reloading the account', async () => {
    const order = [];
    replaceToken.mockImplementation(() => order.push('token'));
    refreshUser.mockImplementation(async () => order.push('compte'));
    authService.changePassword.mockResolvedValue({ data: { data: { message: 'Mot de passe modifié.', token: 'jeton.nouveau' } } });
    const result = setup(() => useChangePassword());

    await act(() => result.current.mutateAsync({ current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026' }));

    expect(replaceToken).toHaveBeenCalledWith('jeton.nouveau');
    expect(order).toEqual(['token', 'compte']);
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

describe('useUpdateLanguage', () => {
  it('saves only the language, refreshes the session and confirms in the NEW language', async () => {
    const fresh = { id: 4, full_name: 'Awa', language: 'en', permissions: [] };
    authService.updateProfile.mockResolvedValue({ data: { data: fresh } });
    const result = setup(() => useUpdateLanguage());

    await act(() => result.current.mutateAsync('en'));

    expect(authService.updateProfile).toHaveBeenCalledWith({ language: 'en' });
    expect(updateUser).toHaveBeenCalledWith(fresh);
    // L'interface est encore en français à cet instant : la confirmation est pourtant écrite en anglais.
    expect(i18n.language).toBe('fr');
    expect(showToast).toHaveBeenCalledWith('Language updated.', 'success');
  });

  it('confirms in French when the user goes back to French', async () => {
    authService.updateProfile.mockResolvedValue({ data: { data: { id: 4, language: 'fr' } } });
    const result = setup(() => useUpdateLanguage());

    await act(() => result.current.mutateAsync('fr'));

    expect(showToast).toHaveBeenCalledWith('Langue mise à jour.', 'success');
  });

  it('keeps the session and shows the server refusal when the language cannot be saved', async () => {
    authService.updateProfile.mockRejectedValue({ response: { status: 400, data: { error: 'La langue doit être fr (français) ou en (anglais).' } } });
    const result = setup(() => useUpdateLanguage());

    await expect(act(() => result.current.mutateAsync('de'))).rejects.toThrow('La langue doit être fr (français) ou en (anglais).');
    expect(updateUser).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });
});
