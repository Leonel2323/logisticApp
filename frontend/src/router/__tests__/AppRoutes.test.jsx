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
vi.mock('../../pages/Fuel', () => ({ default: () => <h1>Carburant</h1> }));
vi.mock('../../pages/BillingItems', () => ({ default: () => <h1>Catalogue des libellés</h1> }));
vi.mock('../../pages/ThirdParties', () => ({ default: () => <h1>Tiers payés</h1> }));
vi.mock('../../pages/BillingSettings', () => ({ default: () => <h1>Paramètres de facturation</h1> }));
vi.mock('../../pages/Notifications', () => ({ default: () => <h1>Notifications</h1> }));
// Compteur du menu (React Query) : simulé, l'aiguillage seul est testé ici.
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: () => ({ unreadCount: 0 }) }));
vi.mock('../../pages/FuelNew', () => ({ default: () => <h1>Nouveau ravitaillement</h1> }));
vi.mock('../../pages/FuelDetail', () => ({ default: () => <h1>Détail ravitaillement</h1> }));
vi.mock('../../pages/FuelEdit', () => ({ default: () => <h1>Modifier ravitaillement</h1> }));
vi.mock('../../pages/ImportFiles', () => ({ default: () => <h1>Import de fichiers</h1> }));
vi.mock('../../pages/Profile', () => ({ default: () => <h1>Mon profil</h1> }));
vi.mock('../../pages/ChangePassword', () => ({ default: () => <h1>Choisissez votre mot de passe</h1> }));
vi.mock('../../pages/UsersAdmin', () => ({ default: () => <h1>Comptes utilisateurs</h1> }));

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

const VIEWER = ['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read', 'fuel:read'];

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

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

const pageTitle = () => screen.getByRole('heading', { level: 1 }).textContent;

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
  ])('le lecteur ouvre %s', (path, title) => {
    renderAt(path);

    expect(pageTitle()).toBe(title);
  });

  it.each([['/bookings/new'], ['/bookings/103/edit'], ['/containers/new'], ['/containers/501/edit'], ['/vehicles/new'], ['/vehicles/7/edit'], ['/drivers/new'], ['/drivers/4/edit'], ['/fuel/new'], ['/fuel/31/edit'], ['/import'], ['/admin/users']])(
    'le lecteur reçoit « Accès refusé » sur %s',
    (path) => {
      renderAt(path);

      expect(pageTitle()).toBe('Accès refusé');
    }
  );

  it('« /containers/new » ouvre la création, jamais la fiche d’un conteneur « new »', () => {
    asUser([...VIEWER, 'containers:create']);
    renderAt('/containers/new');

    expect(pageTitle()).toBe('Nouveau conteneur');
  });

  it('un opérateur ouvre la modification d’un conteneur (la page vérifie ensuite la propriété)', () => {
    asUser([...VIEWER, 'containers:update']);
    renderAt('/containers/501/edit');

    expect(pageTitle()).toBe('Modifier conteneur');
  });

  it('« /vehicles/new » ouvre la création, jamais la fiche d’un véhicule « new »', () => {
    asUser([...VIEWER, 'vehicles:create']);
    renderAt('/vehicles/new');

    expect(pageTitle()).toBe('Nouveau véhicule');
  });

  it('la modification d’un véhicule exige vehicles:update', () => {
    asUser([...VIEWER, 'vehicles:update']);
    renderAt('/vehicles/7/edit');

    expect(pageTitle()).toBe('Modifier véhicule');
  });

  it('« /drivers/new » ouvre la création, jamais la fiche d’un chauffeur « new »', () => {
    asUser([...VIEWER, 'drivers:create']);
    renderAt('/drivers/new');

    expect(pageTitle()).toBe('Nouveau chauffeur');
  });

  it('« /fuel/new » ouvre la saisie d’un plein (operator compris), jamais la fiche « new »', () => {
    asUser([...VIEWER, 'fuel:create']);
    renderAt('/fuel/new');

    expect(pageTitle()).toBe('Nouveau ravitaillement');
  });

  it('la modification d’un ravitaillement exige fuel:update', () => {
    asUser([...VIEWER, 'fuel:create']);
    const { unmount } = renderAt('/fuel/31/edit');
    expect(pageTitle()).toBe('Accès refusé');
    unmount();

    asUser([...VIEWER, 'fuel:update']);
    renderAt('/fuel/31/edit');
    expect(pageTitle()).toBe('Modifier ravitaillement');
  });

  it('la modification d’un chauffeur exige drivers:update', () => {
    asUser([...VIEWER, 'drivers:update']);
    renderAt('/drivers/4/edit');

    expect(pageTitle()).toBe('Modifier chauffeur');
  });

  it('un superviseur ouvre la liste des comptes (lecture)', () => {
    asUser([...VIEWER, 'users:read']);
    renderAt('/admin/users');

    expect(pageTitle()).toBe('Comptes utilisateurs');
  });

  it('un superviseur délégué ouvre l\'import', () => {
    asUser([...VIEWER, 'imports:create']);
    renderAt('/import');

    expect(pageTitle()).toBe('Import de fichiers');
  });

  it('la facturation : catalogue et tiers pour qui les lit, paramètres pour les responsables seulement', () => {
    asUser([...VIEWER, 'billing_items:read', 'third_parties:read']);
    const { unmount } = renderAt('/facturation/catalogue');
    expect(pageTitle()).toBe('Catalogue des libellés');
    unmount();

    renderAt('/facturation/parametres');
    expect(pageTitle()).not.toBe('Paramètres de facturation');
  });

  it('un responsable ouvre les paramètres de facturation et les tiers', () => {
    asUser([...VIEWER, 'settings:read', 'third_parties:read']);
    const { unmount } = renderAt('/facturation/parametres');
    expect(pageTitle()).toBe('Paramètres de facturation');
    unmount();

    renderAt('/facturation/tiers');
    expect(pageTitle()).toBe('Tiers payés');
  });

  it('un visiteur non connecté est envoyé vers la connexion', () => {
    asUser([], { isAuthenticated: false, user: null });
    renderAt('/bookings');

    expect(pageTitle()).toBe('Connexion');
  });

  it('un mot de passe temporaire mène à l\'écran de changement, sans le menu', () => {
    asUser(VIEWER, { mustChangePassword: true });
    renderAt('/bookings');

    expect(pageTitle()).toBe('Choisissez votre mot de passe');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('une adresse inconnue renvoie au tableau de bord', () => {
    renderAt('/nimporte-quoi');

    expect(pageTitle()).toBe('Tableau de bord');
  });
});

describe('racine « / »', () => {
  it('mène au tableau de bord une fois connecté, à la connexion sinon', () => {
    const { unmount } = renderAt('/');
    expect(pageTitle()).toBe('Tableau de bord');
    unmount();

    asUser([], { isAuthenticated: false, user: null });
    renderAt('/');
    expect(pageTitle()).toBe('Connexion');
  });

  it('attend la vérification de session avant de décider', () => {
    asUser([], { isAuthenticated: false, loading: true, user: null });
    renderAt('/');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it("l'application complète (BrowserRouter) démarre sur la page de l'adresse courante", () => {
    window.history.pushState({}, '', '/profil');
    render(<AppRouter />);

    expect(pageTitle()).toBe('Mon profil');
    window.history.pushState({}, '', '/');
  });
});
