import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppRouter, { AppRoutes } from '../AppRouter';

// Pages remplacées par leur titre : on teste ici l'aiguillage et les gardes, pas les pages.
vi.mock('../../pages/Login', () => ({ default: () => <h1>Connexion</h1> }));
vi.mock('../../pages/Dashboard', () => ({ default: () => <h1>Tableau de bord</h1> }));
vi.mock('../../pages/Bookings', () => ({ default: () => <h1>Bookings</h1> }));
vi.mock('../../pages/BookingNew', () => ({ default: () => <h1>Nouveau booking</h1> }));
vi.mock('../../pages/BookingDetail', () => ({ default: () => <h1>Détail booking</h1> }));
vi.mock('../../pages/BookingEdit', () => ({ default: () => <h1>Modifier booking</h1> }));
vi.mock('../../pages/Containers', () => ({ default: () => <h1>Conteneurs</h1> }));
vi.mock('../../pages/ContainerNew', () => ({ default: () => <h1>Nouveau conteneur</h1> }));
vi.mock('../../pages/ContainerDetail', () => ({ default: () => <h1>Détail conteneur</h1> }));
vi.mock('../../pages/ContainerEdit', () => ({ default: () => <h1>Modifier conteneur</h1> }));
vi.mock('../../pages/Clients', () => ({ default: () => <h1>Clients</h1> }));
vi.mock('../../pages/Vehicles', () => ({ default: () => <h1>Véhicules</h1> }));
vi.mock('../../pages/VehicleNew', () => ({ default: () => <h1>Nouveau véhicule</h1> }));
vi.mock('../../pages/VehicleDetail', () => ({ default: () => <h1>Détail véhicule</h1> }));
vi.mock('../../pages/VehicleEdit', () => ({ default: () => <h1>Modifier véhicule</h1> }));
vi.mock('../../pages/Drivers', () => ({ default: () => <h1>Chauffeurs</h1> }));
vi.mock('../../pages/DriverNew', () => ({ default: () => <h1>Nouveau chauffeur</h1> }));
vi.mock('../../pages/DriverDetail', () => ({ default: () => <h1>Détail chauffeur</h1> }));
vi.mock('../../pages/DriverEdit', () => ({ default: () => <h1>Modifier chauffeur</h1> }));
vi.mock('../../pages/BillingItems', () => ({ default: () => <h1>Catalogue des libellés</h1> }));
vi.mock('../../pages/ThirdParties', () => ({ default: () => <h1>Tiers payés</h1> }));
vi.mock('../../pages/BillingSettings', () => ({ default: () => <h1>Paramètres de facturation</h1> }));
vi.mock('../../pages/Notifications', () => ({ default: () => <h1>Notifications</h1> }));
// Compteur du menu (React Query) : simulé, l'aiguillage seul est testé ici.
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => ({ unreadCount: 0 }) }));
vi.mock('../../pages/ImportFiles', () => ({ default: () => <h1>Import de fichiers</h1> }));
vi.mock('../../pages/Profile', () => ({ default: () => <h1>Mon profil</h1> }));
vi.mock('../../pages/ChangePassword', () => ({ default: () => <h1>Choisissez votre mot de passe</h1> }));
vi.mock('../../pages/UsersAdmin', () => ({ default: () => <h1>Comptes utilisateurs</h1> }));

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

const VIEWER = ['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read'];

function asUser(permissions, extra = {}) {
  useAuth.mockReturnValue({
    isAuthenticated: true,
    loading: false,
    mustChangePassword: false,
    user: { id: 4, role: 'viewer', full_name: 'Test Exemple' },
    logout: vi.fn(),
    can: (permission) => permissions.includes(permission),
    ...extra,
  });
}

// Le Layout lit l'état des chargements : un QueryClient, comme dans l'application (App.jsx).
const withQueries = (ui) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;

function renderAt(path) {
  return render(
    withQueries(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    )
  );
}

// Les pages sont chargées à la demande : le titre apparaît après le chargement du morceau.
const pageTitle = async () => (await screen.findByRole('heading', { level: 1 })).textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser(VIEWER);
});

describe('aiguillage et gardes', () => {
  it.each([
    ['/bookings', 'Bookings'],
    ['/bookings/103', 'Détail booking'],
    ['/containers', 'Conteneurs'],
    ['/containers/501', 'Détail conteneur'],
    ['/clients', 'Clients'],
    ['/vehicles', 'Véhicules'],
    ['/vehicles/7', 'Détail véhicule'],
    ['/drivers', 'Chauffeurs'],
    ['/drivers/4', 'Détail chauffeur'],
    ['/profil', 'Mon profil'],
    ['/notifications', 'Notifications'],
    ['/dashboard', 'Tableau de bord'],
  ])('le lecteur ouvre %s', async (path, title) => {
    renderAt(path);

    expect(await pageTitle()).toBe(title);
  });

  it.each([['/bookings/new'], ['/bookings/103/edit'], ['/containers/new'], ['/containers/501/edit'], ['/vehicles/new'], ['/vehicles/7/edit'], ['/drivers/new'], ['/drivers/4/edit'], ['/import'], ['/admin/users']])(
    'le lecteur reçoit « Accès refusé » sur %s',
    async (path) => {
      renderAt(path);

      expect(await pageTitle()).toBe('Accès refusé');
    }
  );

  it('« /containers/new » ouvre la création, jamais la fiche d’un conteneur « new »', async () => {
    asUser([...VIEWER, 'containers:create']);
    renderAt('/containers/new');

    expect(await pageTitle()).toBe('Nouveau conteneur');
  });

  it('un opérateur ouvre la modification d’un conteneur (la page vérifie ensuite la propriété)', async () => {
    asUser([...VIEWER, 'containers:update']);
    renderAt('/containers/501/edit');

    expect(await pageTitle()).toBe('Modifier conteneur');
  });

  it('« /vehicles/new » ouvre la création, jamais la fiche d’un véhicule « new »', async () => {
    asUser([...VIEWER, 'vehicles:create']);
    renderAt('/vehicles/new');

    expect(await pageTitle()).toBe('Nouveau véhicule');
  });

  it('la modification d’un véhicule exige vehicles:update', async () => {
    asUser([...VIEWER, 'vehicles:update']);
    renderAt('/vehicles/7/edit');

    expect(await pageTitle()).toBe('Modifier véhicule');
  });

  it('« /drivers/new » ouvre la création, jamais la fiche d’un chauffeur « new »', async () => {
    asUser([...VIEWER, 'drivers:create']);
    renderAt('/drivers/new');

    expect(await pageTitle()).toBe('Nouveau chauffeur');
  });

  it.each([['/fuel'], ['/fuel/31'], ['/fuel/new'], ['/fuel/31/edit']])('module carburant retiré : %s ramène au tableau de bord', async (path) => {
    renderAt(path);

    expect(await pageTitle()).toBe('Tableau de bord');
  });

  it('la modification d’un chauffeur exige drivers:update', async () => {
    asUser([...VIEWER, 'drivers:update']);
    renderAt('/drivers/4/edit');

    expect(await pageTitle()).toBe('Modifier chauffeur');
  });

  it('un superviseur ouvre la liste des comptes (lecture)', async () => {
    asUser([...VIEWER, 'users:read']);
    renderAt('/admin/users');

    expect(await pageTitle()).toBe('Comptes utilisateurs');
  });

  it('un superviseur délégué ouvre l\'import', async () => {
    asUser([...VIEWER, 'imports:create']);
    renderAt('/import');

    expect(await pageTitle()).toBe('Import de fichiers');
  });

  it('la facturation : catalogue et tiers pour qui les lit, paramètres pour les responsables seulement', async () => {
    asUser([...VIEWER, 'billing_items:read', 'third_parties:read']);
    const { unmount } = renderAt('/facturation/catalogue');
    expect(await pageTitle()).toBe('Catalogue des libellés');
    unmount();

    renderAt('/facturation/parametres');
    expect(await pageTitle()).not.toBe('Paramètres de facturation');
  });

  it('un responsable ouvre les paramètres de facturation et les tiers', async () => {
    asUser([...VIEWER, 'settings:read', 'third_parties:read']);
    const { unmount } = renderAt('/facturation/parametres');
    expect(await pageTitle()).toBe('Paramètres de facturation');
    unmount();

    renderAt('/facturation/tiers');
    expect(await pageTitle()).toBe('Tiers payés');
  });

  it('un visiteur non connecté est envoyé vers la connexion', async () => {
    asUser([], { isAuthenticated: false, user: null });
    renderAt('/bookings');

    expect(await pageTitle()).toBe('Connexion');
  });

  it('un mot de passe temporaire mène à l\'écran de changement, sans le menu', async () => {
    asUser(VIEWER, { mustChangePassword: true });
    renderAt('/bookings');

    expect(await pageTitle()).toBe('Choisissez votre mot de passe');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('une adresse inconnue renvoie au tableau de bord', async () => {
    renderAt('/nimporte-quoi');

    expect(await pageTitle()).toBe('Tableau de bord');
  });
});

describe('racine « / »', () => {
  it('mène au tableau de bord une fois connecté, à la connexion sinon', async () => {
    const { unmount } = renderAt('/');
    expect(await pageTitle()).toBe('Tableau de bord');
    unmount();

    asUser([], { isAuthenticated: false, user: null });
    renderAt('/');
    expect(await pageTitle()).toBe('Connexion');
  });

  it('attend la vérification de session avant de décider', async () => {
    asUser([], { isAuthenticated: false, loading: true, user: null });
    renderAt('/');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it("l'application complète (BrowserRouter) démarre sur la page de l'adresse courante", async () => {
    window.history.pushState({}, '', '/profil');
    render(withQueries(<AppRouter />));

    expect(await pageTitle()).toBe('Mon profil');
    window.history.pushState({}, '', '/');
  });
});
