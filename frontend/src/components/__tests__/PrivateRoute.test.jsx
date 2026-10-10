import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PrivateRoute from '../PrivateRoute';

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<h1>Page de connexion</h1>} />
        <Route element={<PrivateRoute />}>
          <Route path="/bookings" element={<h1>Page bookings</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PrivateRoute', () => {
  it('redirects a visitor without session to the login page', () => {
    useAuth.mockReturnValue({ isAuthenticated: false, loading: false });

    renderAt('/bookings');

    expect(screen.getByRole('heading', { name: 'Page de connexion' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Page bookings' })).not.toBeInTheDocument();
  });

  it('waits for the session check before deciding (no flash of the login page)', () => {
    useAuth.mockReturnValue({ isAuthenticated: false, loading: true });

    renderAt('/bookings');

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('renders the protected page for an authenticated user', () => {
    useAuth.mockReturnValue({ isAuthenticated: true, loading: false });

    renderAt('/bookings');

    expect(screen.getByRole('heading', { name: 'Page bookings' })).toBeInTheDocument();
  });
});
