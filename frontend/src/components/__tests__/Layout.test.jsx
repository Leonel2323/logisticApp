import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Layout from '../Layout';

const { useAuth, logout, useNotifications } = vi.hoisted(() => ({ useAuth: vi.fn(), logout: vi.fn(), useNotifications: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
// Le compteur de notifications vient de son hook (React Query), simulé ici.
vi.mock('../../hooks/useNotifications', () => ({ useNotifications }));

function renderLayout(path = '/bookings') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/bookings" element={<h1>Page bookings</h1>} />
          <Route path="/containers" element={<h1>Page conteneurs</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const menuButton = () => screen.getByRole('button', { name: 'Ouvrir le menu' });
const drawer = () => screen.queryByRole('dialog', { name: 'Menu principal' });

// Toutes les permissions de lecture + l'import : le menu complet.
const ALL = ['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read', 'fuel:read', 'imports:create'];

function asUser(permissions = ALL, user = { id: 1, role: 'admin', full_name: 'Awa Ndjock', email: 'admin@example.com' }) {
  useAuth.mockReturnValue({ user, logout, can: (permission) => permissions.includes(permission) });
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  useNotifications.mockReturnValue({ unreadCount: 0 });
});

afterEach(() => {
  document.body.style.overflow = '';
});

describe('Layout — structure', () => {
  it('renders the page inside a main region reachable by a skip link', () => {
    renderLayout();

    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { name: 'Page bookings' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', `#${main.id}`);
  });

  it('highlights the current page in the sidebar navigation', () => {
    renderLayout('/bookings');

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Bookings' })).toHaveAttribute('aria-current', 'page');
  });

  it('labels the menu in French', () => {
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Tableau de bord',
      'Notifications',
      'Bookings',
      'Conteneurs',
      'Clients',
      'Véhicules',
      'Chauffeurs',
      'Carburant',
      'Import de fichiers',
    ]);
  });

  it('only lists the pages the user may open (permissions from the server, not the role)', () => {
    // Superviseur sans délégation : pas d'import ; aucun droit sur le carburant.
    asUser(['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read'], { id: 2, role: 'supervisor', full_name: 'Test Exemple' });
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Tableau de bord',
      'Notifications',
      'Bookings',
      'Conteneurs',
      'Clients',
      'Véhicules',
      'Chauffeurs',
    ]);
  });

  it('shows the delegated import to a supervisor who has the permission', () => {
    asUser(['bookings:read', 'imports:create'], { id: 2, role: 'supervisor', full_name: 'Test Exemple' });
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Import de fichiers' })).toBeInTheDocument();
  });

  it('shows « Comptes » (account administration) to whoever may read the accounts', () => {
    asUser([...ALL, 'users:read']);
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Comptes' })).toHaveAttribute('href', '/admin/users');
  });

  it('shows who is logged in, with a link to « Mon profil »', () => {
    renderLayout();

    const sidebar = screen.getByRole('complementary', { name: 'Barre latérale' });
    const profile = within(sidebar).getByRole('link', { name: /Mon profil/ });
    expect(profile).toHaveAttribute('href', '/profil');
    expect(profile).toHaveTextContent('Awa Ndjock');
    expect(profile).toHaveTextContent('Administrateur');
    expect(screen.getByRole('banner')).toContainElement(screen.getByRole('link', { name: 'Mon profil' }));
  });
});

describe('Layout — menu mobile', () => {
  it('starts closed, with an accessible menu button', () => {
    renderLayout();

    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton()).toHaveAttribute('aria-controls');
    expect(drawer()).not.toBeInTheDocument();
  });

  it('opens a modal drawer, moves focus inside and locks the page scroll', async () => {
    const user = userEvent.setup();
    renderLayout();

    await user.click(menuButton());

    const panel = drawer();
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(panel).getByRole('button', { name: 'Fermer le menu' })).toHaveFocus();
    expect(within(panel).getByRole('link', { name: 'Conteneurs' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('closes with Escape and gives focus back to the menu button', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(menuButton());

    await user.keyboard('{Escape}');

    expect(drawer()).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('closes when clicking outside the panel', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(menuButton());

    await user.click(screen.getByTestId('menu-backdrop'));

    expect(drawer()).not.toBeInTheDocument();
  });

  it('closes after navigating to another page', async () => {
    const user = userEvent.setup();
    renderLayout('/bookings');
    await user.click(menuButton());

    await user.click(within(drawer()).getByRole('link', { name: 'Conteneurs' }));

    expect(screen.getByRole('heading', { name: 'Page conteneurs' })).toBeInTheDocument();
    expect(drawer()).not.toBeInTheDocument();
  });

  it('keeps keyboard focus inside the open drawer', async () => {
    const user = userEvent.setup();
    renderLayout();
    await user.click(menuButton());
    const panel = drawer();
    const focusables = within(panel).getAllByRole('link').concat(within(panel).getAllByRole('button'));

    for (let i = 0; i < focusables.length + 2; i += 1) {
      await user.tab();
      expect(panel.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(panel.contains(document.activeElement)).toBe(true);
  });
});

describe('Layout — déconnexion', () => {
  it('logs out from the sidebar', async () => {
    const user = userEvent.setup();
    renderLayout();

    const nav = screen.getByRole('complementary', { name: 'Barre latérale' });
    await user.click(within(nav).getByRole('button', { name: 'Déconnexion' }));

    expect(logout).toHaveBeenCalled();
  });
});

describe('Layout — notifications', () => {
  it('shows the unread count next to « Notifications » in the sidebar, read in words', () => {
    useNotifications.mockReturnValue({ unreadCount: 3 });
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const link = within(nav).getByRole('link', { name: /^Notifications/ });
    expect(link).toHaveAttribute('href', '/notifications');
    expect(link).toHaveAccessibleName('Notifications, 3 non lues');
    expect(within(link).getByText('3')).toHaveAttribute('aria-hidden', 'true');
  });

  it('caps the badge at « 9+ » and hides it when everything is read', () => {
    useNotifications.mockReturnValue({ unreadCount: 12 });
    const { unmount } = renderLayout();
    expect(screen.getAllByText('9+').length).toBeGreaterThan(0);
    unmount();

    useNotifications.mockReturnValue({ unreadCount: 0 });
    renderLayout();
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByText('9+')).not.toBeInTheDocument();
  });

  it('puts a bell in the mobile top bar, named with the unread count', () => {
    useNotifications.mockReturnValue({ unreadCount: 1 });
    renderLayout();

    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('link', { name: 'Notifications, 1 non lue' })).toHaveAttribute('href', '/notifications');
  });
});
