import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PrivateRoute from '../PrivateRoute';

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));

function LoginProbe() {
  const location = useLocation();
  return <h1>Page de connexion (retour : {location.state?.from ?? 'aucun'})</h1>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route element={<PrivateRoute />}>
          <Route path="/bookings" element={<h1>Page bookings</h1>} />
          <Route path="/changer-mot-de-passe" element={<h1>Changer le mot de passe</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PrivateRoute — serveur injoignable', () => {
  it('neither sends to the login page nor shows the page: explains and offers to retry', () => {
    const retrySession = vi.fn();
    useAuth.mockReturnValue({ isAuthenticated: true, loading: false, sessionUnavailable: true, retrySession, logout: vi.fn() });
    renderAt('/bookings');

    expect(screen.getByRole('heading', { name: 'Serveur injoignable' })).toBeInTheDocument();
    expect(screen.queryByText('Page bookings')).not.toBeInTheDocument();
    expect(screen.queryByText(/Page de connexion/)).not.toBeInTheDocument();
  });
});

describe('PrivateRoute', () => {
  it('redirects a visitor without session to the login page, remembering where they were going', () => {
    useAuth.mockReturnValue({ isAuthenticated: false, loading: false, mustChangePassword: false });

    renderAt('/bookings?status=retard');

    expect(screen.getByRole('heading')).toHaveTextContent('Page de connexion (retour : /bookings?status=retard)');
    expect(screen.queryByRole('heading', { name: 'Page bookings' })).not.toBeInTheDocument();
  });

  it('waits for the session check before deciding (no flash of the login page)', () => {
    useAuth.mockReturnValue({ isAuthenticated: false, loading: true, mustChangePassword: false });

    renderAt('/bookings');

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
  });

  it('renders the protected page for an authenticated user', () => {
    useAuth.mockReturnValue({ isAuthenticated: true, loading: false, mustChangePassword: false });

    renderAt('/bookings');

    expect(screen.getByRole('heading', { name: 'Page bookings' })).toBeInTheDocument();
  });

  it('forces the change of a temporary password before any other page', () => {
    useAuth.mockReturnValue({ isAuthenticated: true, loading: false, mustChangePassword: true });

    renderAt('/bookings');

    expect(screen.getByRole('heading', { name: 'Changer le mot de passe' })).toBeInTheDocument();
  });

  it('sends back to the dashboard once the password no longer needs changing', () => {
    useAuth.mockReturnValue({ isAuthenticated: true, loading: false, mustChangePassword: false });

    render(
      <MemoryRouter initialEntries={['/changer-mot-de-passe']}>
        <Routes>
          <Route element={<PrivateRoute />}>
            <Route path="/changer-mot-de-passe" element={<h1>Changer le mot de passe</h1>} />
            <Route path="/dashboard" element={<h1>Tableau de bord</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
  });
});
