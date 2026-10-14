import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Containers from '../Containers';
import LocationProbe from '../../test/LocationProbe';

const { useContainers, refetch, useAuth } = vi.hoisted(() => ({
  useContainers: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock('../../hooks/useContainers', () => ({ useContainers }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

function grant(permissions) {
  useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/containers']}>
      <Routes>
        <Route path="/containers" element={<Containers />} />
        <Route path="/containers/new" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

function mockQuery(state) {
  useContainers.mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null, refetch, ...state });
}

beforeEach(() => {
  vi.clearAllMocks();
  grant(['containers:read', 'containers:create']);
});

describe('Containers', () => {
  it('shows the total number of containers, not the size of the first page', () => {
    mockQuery({ data: { containers: [{ id: 1 }], pagination: { page: 1, limit: 1, total: 514, totalPages: 514 } } });

    renderPage();

    expect(screen.getByText('514 conteneur(s)')).toBeInTheDocument();
  });

  it('shows a loading state instead of a misleading 0', () => {
    mockQuery({ isLoading: true });

    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Chargement...');
    expect(screen.queryByText(/conteneur\(s\)/)).not.toBeInTheDocument();
  });

  it('shows the API error with a retry button', async () => {
    const user = userEvent.setup();
    mockQuery({ isError: true, error: new Error('Erreur interne du serveur.') });

    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('falls back to a French message when the error has none', () => {
    mockQuery({ isError: true, error: null });

    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger les conteneurs.');
  });

  it('opens the creation form', async () => {
    const user = userEvent.setup();
    mockQuery({ data: { containers: [], pagination: { total: 0 } } });
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Nouveau conteneur' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/containers/new');
  });

  it('hides the creation button from a role that cannot create containers', () => {
    grant(['containers:read']);
    mockQuery({ data: { containers: [], pagination: { total: 3 } } });

    renderPage();

    expect(screen.getByText('3 conteneur(s)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouveau conteneur' })).not.toBeInTheDocument();
  });
});

describe('Containers — formulaire ouvert d’ici : « Annuler » y ramène', () => {
  it('Nouveau conteneur transmet la liste comme page de retour', async () => {
    grant(['containers:read', 'containers:create']);
    render(
      <MemoryRouter initialEntries={['/containers']}>
        <Routes>
          <Route path="/containers" element={<Containers />} />
          <Route path="/containers/new" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau conteneur' }));

    expect(screen.getByTestId('return-to')).toHaveTextContent('/containers');
  });
});
