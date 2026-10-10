import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../AuthContext';

const authService = vi.hoisted(() => ({ me: vi.fn(), login: vi.fn(), logout: vi.fn() }));

vi.mock('../../services/authService', () => authService);

// Expose l'état du contexte et ses actions au test.
let auth;
function Probe() {
  auth = useAuth();
  if (auth.loading) return <p>chargement</p>;
  return <p>{auth.isAuthenticated ? `connecté : ${auth.user?.email ?? '?'}` : 'déconnecté'}</p>;
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('AuthContext — restauration de session', () => {
  it('without a stored token, finishes loading as logged out without calling the API', async () => {
    renderProvider();

    expect(await screen.findByText('déconnecté')).toBeInTheDocument();
    expect(authService.me).not.toHaveBeenCalled();
  });

  it('restores the user from a valid stored token', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { id: 1, email: 'admin@example.com', role: 'admin' } } });

    renderProvider();

    expect(screen.getByText('chargement')).toBeInTheDocument();
    expect(await screen.findByText('connecté : admin@example.com')).toBeInTheDocument();
  });

  it('drops an expired or invalid stored token', async () => {
    localStorage.setItem('token', 'token-expire');
    authService.me.mockRejectedValue(Object.assign(new Error('401'), { response: { status: 401 } }));

    renderProvider();

    expect(await screen.findByText('déconnecté')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });
});

describe('AuthContext — connexion / déconnexion', () => {
  it('login stores the token and exposes the user', async () => {
    authService.login.mockResolvedValue({
      data: { data: { token: 'nouveau-token', user: { id: 2, email: 'operateur@example.com', role: 'operator' } } },
    });
    renderProvider();
    await screen.findByText('déconnecté');

    let returned;
    await act(async () => {
      returned = await auth.login('operateur@example.com', 'secret');
    });

    expect(authService.login).toHaveBeenCalledWith('operateur@example.com', 'secret');
    expect(returned).toEqual({ id: 2, email: 'operateur@example.com', role: 'operator' });
    expect(localStorage.getItem('token')).toBe('nouveau-token');
    expect(screen.getByText('connecté : operateur@example.com')).toBeInTheDocument();
  });

  it('login failure leaves the session empty and lets the caller handle the error', async () => {
    authService.login.mockRejectedValue(new Error('Email ou mot de passe incorrect.'));
    renderProvider();
    await screen.findByText('déconnecté');

    await expect(act(() => auth.login('x@example.com', 'mauvais'))).rejects.toThrow('Email ou mot de passe incorrect.');
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('logout clears the local session even when the API is unreachable', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { id: 1, email: 'admin@example.com' } } });
    authService.logout.mockRejectedValue(new Error('Network Error'));
    renderProvider();
    await screen.findByText('connecté : admin@example.com');

    await act(() => auth.logout());

    await waitFor(() => expect(screen.getByText('déconnecté')).toBeInTheDocument());
    expect(localStorage.getItem('token')).toBeNull();
  });
});
