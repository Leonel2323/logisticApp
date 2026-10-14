import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AccessDenied from '../AccessDenied';
import RequirePermission from '../RequirePermission';
import RoleGuard from '../RoleGuard';

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

function asUser(role, permissions) {
  useAuth.mockReturnValue({ user: { id: 1, role }, can: (permission) => permissions.includes(permission) });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RoleGuard', () => {
  it('shows its content only with the permission', () => {
    asUser('viewer', ['bookings:read']);
    const { rerender } = render(<RoleGuard permission="bookings:read"><button type="button">Voir</button></RoleGuard>);
    expect(screen.getByRole('button', { name: 'Voir' })).toBeInTheDocument();

    rerender(<RoleGuard permission="bookings:delete"><button type="button">Supprimer</button></RoleGuard>);
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('renders the fallback instead, when given', () => {
    asUser('viewer', []);
    render(<RoleGuard permission="cash:read" fallback={<p>Lecture seule</p>}><p>Caisse</p></RoleGuard>);

    expect(screen.getByText('Lecture seule')).toBeInTheDocument();
    expect(screen.queryByText('Caisse')).not.toBeInTheDocument();
  });
});

describe('RequirePermission (routes)', () => {
  function renderAt(permissions) {
    asUser('operator', permissions);
    return render(
      <MemoryRouter initialEntries={['/import']}>
        <Routes>
          <Route element={<RequirePermission permission="imports:create" />}>
            <Route path="/import" element={<h1>Import Excel</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  }

  it('renders the page with the permission', () => {
    renderAt(['imports:create']);

    expect(screen.getByRole('heading', { name: 'Import Excel' })).toBeInTheDocument();
  });

  it('shows « Accès refusé » without it — the URL stays, nothing of the page is rendered', () => {
    renderAt([]);

    expect(screen.getByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Import Excel' })).not.toBeInTheDocument();
  });
});

describe('AccessDenied', () => {
  it('explains the refusal with the user role and offers a way out', () => {
    asUser('viewer', []);
    render(
      <MemoryRouter>
        <AccessDenied />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeInTheDocument();
    expect(screen.getByText(/Votre rôle/)).toHaveTextContent('Votre rôle (Lecteur) ne donne pas accès à cette page.');
    expect(screen.getByRole('link', { name: 'Retour au tableau de bord' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Voir mes accès' })).toHaveAttribute('href', '/profil');
  });
});
