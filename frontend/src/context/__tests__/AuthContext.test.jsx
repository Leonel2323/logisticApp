import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { AuthProvider, useAuth } from '../AuthContext';

const { authService, api } = vi.hoisted(() => ({
  authService: { me: vi.fn(), login: vi.fn(), logout: vi.fn() },
  api: { handler: null, setUnauthorizedHandler: vi.fn() },
}));

vi.mock('../../services/authService', () => authService);
vi.mock('../../services/api', () => ({
  default: {},
  setUnauthorizedHandler: (handler) => {
    api.handler = handler;
    api.setUnauthorizedHandler(handler);
  },
}));

const ADMIN = { id: 1, email: 'admin@example.com', full_name: 'Admin Test', role: 'admin', permissions: ['bookings:read', 'bookings:create'] };
const VIEWER = { id: 4, email: 'lecteur@example.com', full_name: 'Lecteur Test', role: 'viewer', permissions: ['bookings:read'] };

// Expose l'état du contexte et ses actions au test.
let auth;
function Probe() {
  auth = useAuth();
  if (auth.loading) return <p>chargement</p>;
  return <p>{auth.isAuthenticated ? `connecté : ${auth.user?.email ?? '?'}` : 'déconnecté'}</p>;
}

let queryClient;
function renderProvider() {
  queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.handler = null;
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

  it('restores the user and their permissions from a valid stored token', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: ADMIN } });

    renderProvider();

    expect(screen.getByText('chargement')).toBeInTheDocument();
    expect(await screen.findByText('connecté : admin@example.com')).toBeInTheDocument();
    expect(auth.permissions).toEqual(['bookings:read', 'bookings:create']);
  });

  it('drops an expired or invalid stored token', async () => {
    localStorage.setItem('token', 'token-expire');
    authService.me.mockRejectedValue(Object.assign(new Error('401'), { response: { status: 401 } }));

    renderProvider();

    expect(await screen.findByText('déconnecté')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });
});

describe('AuthContext — serveur injoignable au démarrage', () => {
  const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

  it('keeps the stored token when the API cannot be reached (restart, network cut)', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockRejectedValue(networkError());

    renderProvider();

    await waitFor(() => expect(auth.loading).toBe(false));
    expect(localStorage.getItem('token')).toBe('token-valide');
    expect(auth.user).toBeNull();
    expect(auth.sessionUnavailable).toBe(true);
  });

  it('keeps the token on a server error too (5xx): only a real refusal ends the session', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockRejectedValue(Object.assign(new Error('500'), { response: { status: 500 } }));

    renderProvider();

    await waitFor(() => expect(auth.sessionUnavailable).toBe(true));
    expect(localStorage.getItem('token')).toBe('token-valide');
  });

  it('drops the token on a 403 as on a 401 (disabled account)', async () => {
    localStorage.setItem('token', 'token-desactive');
    authService.me.mockRejectedValue(Object.assign(new Error('403'), { response: { status: 403 } }));

    renderProvider();

    expect(await screen.findByText('déconnecté')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    expect(auth.sessionUnavailable).toBe(false);
  });

  it('retrySession restores the session once the API answers again', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ data: { data: ADMIN } });

    renderProvider();
    await waitFor(() => expect(auth.sessionUnavailable).toBe(true));

    await act(() => auth.retrySession());

    expect(auth.sessionUnavailable).toBe(false);
    expect(screen.getByText('connecté : admin@example.com')).toBeInTheDocument();
  });

  it('retries by itself when the browser gets the network back', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ data: { data: ADMIN } });

    renderProvider();
    await waitFor(() => expect(auth.sessionUnavailable).toBe(true));

    act(() => window.dispatchEvent(new Event('online')));

    expect(await screen.findByText('connecté : admin@example.com')).toBeInTheDocument();
  });
});

describe('AuthContext — permissions', () => {
  it('can() answers from the permissions sent by the server, never from the role', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...VIEWER, role: 'admin' } } });
    renderProvider();
    await screen.findByText('connecté : lecteur@example.com');

    expect(auth.can('bookings:read')).toBe(true);
    expect(auth.can('bookings:create')).toBe(false);
  });

  it('denies everything when logged out', async () => {
    renderProvider();
    await screen.findByText('déconnecté');

    expect(auth.can('bookings:read')).toBe(false);
    expect(auth.permissions).toEqual([]);
  });

  it('exposes the obligation to change a temporary password', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...VIEWER, must_change_password: true } } });
    renderProvider();
    await screen.findByText('connecté : lecteur@example.com');

    expect(auth.mustChangePassword).toBe(true);
  });

  it('refreshUser reloads the account (e.g. after a password change), updateUser merges a server answer', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me
      .mockResolvedValueOnce({ data: { data: { ...VIEWER, must_change_password: true } } })
      .mockResolvedValueOnce({ data: { data: { ...VIEWER, must_change_password: false } } });
    renderProvider();
    await screen.findByText('connecté : lecteur@example.com');

    await act(() => auth.refreshUser());
    expect(auth.mustChangePassword).toBe(false);

    act(() => auth.updateUser({ ...VIEWER, full_name: 'Nouveau Nom' }));
    expect(auth.user.full_name).toBe('Nouveau Nom');
  });

  it('replaceToken keeps the session with the token issued after a password change', async () => {
    localStorage.setItem('token', 'ancien-jeton');
    authService.me.mockResolvedValue({ data: { data: VIEWER } });
    renderProvider();
    await screen.findByText('connecté : lecteur@example.com');

    act(() => auth.replaceToken('nouveau-jeton'));

    expect(localStorage.getItem('token')).toBe('nouveau-jeton');
    expect(auth.token).toBe('nouveau-jeton');
    expect(auth.user).toEqual(VIEWER);
  });
});

describe('AuthContext — connexion / déconnexion', () => {
  it('login stores the token and exposes the user', async () => {
    authService.login.mockResolvedValue({ data: { data: { token: 'nouveau-token', user: VIEWER } } });
    renderProvider();
    await screen.findByText('déconnecté');

    let returned;
    await act(async () => {
      returned = await auth.login('lecteur@example.com', 'secret');
    });

    expect(authService.login).toHaveBeenCalledWith('lecteur@example.com', 'secret');
    expect(returned).toEqual(VIEWER);
    expect(localStorage.getItem('token')).toBe('nouveau-token');
    expect(screen.getByText('connecté : lecteur@example.com')).toBeInTheDocument();
  });

  it('login failure leaves the session empty and lets the caller handle the error', async () => {
    authService.login.mockRejectedValue(new Error('Email ou mot de passe incorrect.'));
    renderProvider();
    await screen.findByText('déconnecté');

    await expect(act(() => auth.login('x@example.com', 'mauvais'))).rejects.toThrow('Email ou mot de passe incorrect.');
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('logout clears the session AND the data cache (shared workstation), even when the API is unreachable', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: ADMIN } });
    authService.logout.mockRejectedValue(new Error('Network Error'));
    renderProvider();
    await screen.findByText('connecté : admin@example.com');
    queryClient.setQueryData(['bookings', {}], { bookings: [{ id: 1 }] });

    await act(() => auth.logout());

    await waitFor(() => expect(screen.getByText('déconnecté')).toBeInTheDocument());
    expect(localStorage.getItem('token')).toBeNull();
    expect(queryClient.getQueryData(['bookings', {}])).toBeUndefined();
    expect(auth.sessionNotice).toBeNull();
  });
});

describe('AuthContext — session expirée ou compte désactivé', () => {
  it('a 401 from any request ends the session, clears the cache and explains why', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: ADMIN } });
    renderProvider();
    await screen.findByText('connecté : admin@example.com');
    queryClient.setQueryData(['bookings', {}], { bookings: [{ id: 1 }] });

    act(() => api.handler());

    expect(screen.getByText('déconnecté')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    expect(queryClient.getQueryData(['bookings', {}])).toBeUndefined();
    // Clé de traduction : la page de connexion l'écrit dans la langue en cours.
    expect(auth.sessionNotice).toBe('auth:session.refused');
    // Le serveur a déjà refusé le token : pas d'appel de déconnexion inutile.
    expect(authService.logout).not.toHaveBeenCalled();
  });

  it('the notice disappears once read, and after a new login', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: ADMIN } });
    authService.login.mockResolvedValue({ data: { data: { token: 'nouveau', user: ADMIN } } });
    renderProvider();
    await screen.findByText('connecté : admin@example.com');

    act(() => api.handler());
    act(() => auth.clearSessionNotice());
    expect(auth.sessionNotice).toBeNull();

    act(() => api.handler());
    await act(() => auth.login('admin@example.com', 'secret'));
    expect(auth.sessionNotice).toBeNull();
  });

  it('unregisters its handler when unmounted', async () => {
    const { unmount } = renderProvider();
    await screen.findByText('déconnecté');

    unmount();

    expect(api.setUnauthorizedHandler).toHaveBeenLastCalledWith(null);
  });
});

describe('AuthContext — langue du compte', () => {
  it('applies the language of the account to the interface when the session is restored', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...ADMIN, language: 'en' } } });

    renderProvider();
    await screen.findByText('connecté : admin@example.com');

    await waitFor(() => expect(i18n.language).toBe('en'));
  });

  it('applies it after a login, so the interface follows the person on every device', async () => {
    authService.login.mockResolvedValue({ data: { data: { token: 'jeton', user: { ...ADMIN, language: 'en' } } } });
    renderProvider();
    await screen.findByText('déconnecté');

    await act(() => auth.login('admin@example.com', 'secret'));

    await waitFor(() => expect(i18n.language).toBe('en'));
  });

  it('applies a language changed from the profile (the server answer replaces the account)', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...ADMIN, language: 'fr' } } });
    renderProvider();
    await screen.findByText('connecté : admin@example.com');
    expect(i18n.language).toBe('fr');

    act(() => auth.updateUser({ ...ADMIN, language: 'en' }));

    await waitFor(() => expect(i18n.language).toBe('en'));
  });

  it('keeps the current language for an account that has none, and ignores an unknown one', async () => {
    await i18n.changeLanguage('en');
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...ADMIN, language: 'de' } } });

    renderProvider();
    await screen.findByText('connecté : admin@example.com');

    expect(i18n.language).toBe('en');
  });

  it('keeps the language after the user signs out (the login page speaks it too)', async () => {
    localStorage.setItem('token', 'token-valide');
    authService.me.mockResolvedValue({ data: { data: { ...ADMIN, language: 'en' } } });
    authService.logout.mockResolvedValue({});
    renderProvider();
    await screen.findByText('connecté : admin@example.com');
    await waitFor(() => expect(i18n.language).toBe('en'));

    await act(() => auth.logout());

    expect(screen.getByText('déconnecté')).toBeInTheDocument();
    expect(i18n.language).toBe('en');
  });
});
