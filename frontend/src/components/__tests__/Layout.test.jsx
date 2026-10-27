import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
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
          <Route path="/dashboard" element={<h1>Page tableau de bord</h1>} />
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
  window.localStorage.clear();
  window.sessionStorage.clear();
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
      'Bookings',
      'Conteneurs',
      'Clients',
      'Véhicules',
      'Chauffeurs',
      'Carburant',
      'Import de fichiers',
    ]);
  });

  it('does not repeat the sections of « Mon profil » in the menu (they open from the profile)', () => {
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    ['Notifications', 'Mes téléchargements', 'Mes accès', 'Sécurité', 'Informations personnelles', 'Compte professionnel'].forEach((label) => {
      expect(within(nav).queryByRole('link', { name: new RegExp(`^${label}`) })).not.toBeInTheDocument();
    });
  });

  it('only lists the pages the user may open (permissions from the server, not the role)', () => {
    // Superviseur sans délégation : pas d'import ; aucun droit sur le carburant.
    asUser(['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read'], { id: 2, role: 'supervisor', full_name: 'Test Exemple' });
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Tableau de bord',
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

  it('groups the billing pages under « Facturation », each shown with its own permission', () => {
    asUser(['billing_items:read', 'third_parties:read', 'settings:read']);
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const billing = within(nav).getByRole('list', { name: 'Facturation' });
    expect(within(billing).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Catalogue', '/facturation/catalogue'],
      ['Tiers payés', '/facturation/tiers'],
      ['Paramètres', '/facturation/parametres'],
    ]);
  });

  it('hides the billing settings from whoever may not read them (operator, viewer)', () => {
    asUser(['billing_items:read', 'third_parties:read']);
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).queryByRole('link', { name: 'Paramètres' })).not.toBeInTheDocument();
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
  it('keeps the bell at the top of the sidebar, with the unread count read in words', () => {
    useNotifications.mockReturnValue({ unreadCount: 3 });
    renderLayout();

    const sidebar = screen.getByRole('complementary', { name: 'Barre latérale' });
    const link = within(sidebar).getByRole('link', { name: /^Notifications/ });
    expect(link).toHaveAttribute('href', '/notifications');
    expect(link).toHaveAccessibleName('Notifications, 3 non lues');
    expect(within(link).getByText('3')).toHaveAttribute('aria-hidden', 'true');
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('caps the badge at « 9+ » and hides it when everything is read', () => {
    useNotifications.mockReturnValue({ unreadCount: 12 });
    const { unmount } = renderLayout();
    expect(screen.getAllByText('9+').length).toBeGreaterThan(0);
    unmount();

    useNotifications.mockReturnValue({ unreadCount: 0 });
    renderLayout();
    const sidebar = screen.getByRole('complementary', { name: 'Barre latérale' });
    expect(within(sidebar).getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByText('9+')).not.toBeInTheDocument();
  });

  it('puts a bell in the mobile top bar, named with the unread count', () => {
    useNotifications.mockReturnValue({ unreadCount: 1 });
    renderLayout();

    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('link', { name: 'Notifications, 1 non lue' })).toHaveAttribute('href', '/notifications');
  });
});

describe('Layout — langue', () => {
  const sidebar = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }));

  it('names the menu in French by default, with the plural of the unread count', () => {
    useNotifications.mockReturnValue({ unreadCount: 3 });
    renderLayout();

    expect(sidebar().getAllByRole('link').map((link) => link.textContent.replace(/, .*$/, '').replace(/\d+\+?$/, ''))).toEqual(
      expect.arrayContaining(['Tableau de bord', 'Bookings', 'Conteneurs', 'Clients', 'Véhicules', 'Chauffeurs', 'Carburant', 'Import de fichiers'])
    );
    // Barre latérale et barre du haut : le même lien aux deux endroits.
    expect(screen.getAllByRole('link', { name: 'Notifications, 3 non lues' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Barre latérale' })).toBeInTheDocument();
  });

  it('says « 1 non lue » for a single unread notification', () => {
    useNotifications.mockReturnValue({ unreadCount: 1 });
    renderLayout();

    expect(screen.getAllByRole('link', { name: 'Notifications, 1 non lue' })).toHaveLength(2);
  });

  it('is entirely in English for an English interface: menu, landmarks, buttons and unread count', async () => {
    await setLanguage('en');
    useNotifications.mockReturnValue({ unreadCount: 3 });
    renderLayout();

    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(nav.getByRole('link', { name: 'Containers' })).toHaveAttribute('href', '/containers');
    expect(nav.getByRole('link', { name: 'Vehicles' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Drivers' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Fuel' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'File import' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Notifications, 3 unread' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#contenu');
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Sign out' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Open the menu' })).toBeInTheDocument();
    // Le nom du compte garde le rôle dans la langue en cours.
    expect(screen.getAllByText('Administrator').length).toBeGreaterThan(0);
  });

  it('opens a drawer named in English, with a close button named in English', async () => {
    await setLanguage('en');
    renderLayout();

    await userEvent.click(screen.getByRole('button', { name: 'Open the menu' }));

    expect(screen.getByRole('dialog', { name: 'Main menu' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navigation menu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close the menu' })).toBeInTheDocument();
  });

  it('is redrawn when the language changes while the page is displayed', async () => {
    renderLayout();
    expect(screen.getAllByText('Conteneurs').length).toBeGreaterThan(0);

    await setLanguage('en');

    expect(await screen.findAllByText('Containers')).not.toHaveLength(0);
    expect(screen.queryByText('Conteneurs')).not.toBeInTheDocument();
  });

  it('never hides a link the role may use, in either language', async () => {
    await setLanguage('en');
    asUser(['bookings:read']);
    renderLayout();

    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(nav.getByRole('link', { name: 'Bookings' })).toBeInTheDocument();
    expect(nav.queryByRole('link', { name: 'Containers' })).not.toBeInTheDocument();
  });
});

describe('Layout — menu latéral premium', () => {
  const nav = () => screen.getByRole('navigation', { name: 'Navigation principale' });
  const sidebar = () => screen.getByRole('complementary', { name: 'Barre latérale' });

  it('puts an icon on the left of every label', () => {
    asUser([...ALL, 'users:read']);
    renderLayout();

    const links = within(nav()).getAllByRole('link');
    expect(links).toHaveLength(9);
    links.forEach((link) => {
      const icon = link.querySelector('svg');
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      // L'icône précède le libellé.
      expect(link.firstElementChild).toContainElement(icon);
    });
  });

  it('groups the pages by trade, in lists named for screen readers only, the dashboard first and alone', () => {
    asUser([...ALL, 'users:read']);
    renderLayout();

    const lists = within(nav()).getAllByRole('list');
    expect(lists.map((list) => list.getAttribute('aria-label'))).toEqual([null, 'Exploitation', 'Flotte', 'Administration']);
    // Aucun titre de groupe visible : de simples séparateurs libèrent la place.
    ['Exploitation', 'Flotte', 'Administration'].forEach((title) => expect(within(nav()).queryByText(title)).not.toBeInTheDocument());
    expect(within(lists[0]).getAllByRole('link').map((link) => link.textContent)).toEqual(['Tableau de bord']);
    expect(within(lists[1]).getAllByRole('link').map((link) => link.textContent)).toEqual(['Bookings', 'Conteneurs', 'Clients']);
    expect(within(lists[2]).getAllByRole('link').map((link) => link.textContent)).toEqual(['Véhicules', 'Chauffeurs', 'Carburant']);
    expect(within(lists[3]).getAllByRole('link').map((link) => link.textContent)).toEqual(['Import de fichiers', 'Comptes']);
  });

  it('hides a group whose pages are all forbidden, separator included', () => {
    asUser(['bookings:read']);
    renderLayout();

    expect(within(nav()).getAllByRole('list').map((list) => list.getAttribute('aria-label'))).toEqual([null, 'Exploitation']);
    expect(within(nav()).getAllByTestId('nav-separator')).toHaveLength(1);
  });

  it('makes the FORTRANS brand a way back to the dashboard, in the sidebar and in the mobile bar', () => {
    renderLayout();

    expect(within(sidebar()).getByRole('link', { name: 'FORTRANS Logistics, tableau de bord' })).toHaveAttribute('href', '/dashboard');
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'FORTRANS Logistics, tableau de bord' })).toHaveAttribute('href', '/dashboard');
    expect(sidebar()).toHaveTextContent('FORTRANS');
    expect(document.body).not.toHaveTextContent(/SOBRO/i);
  });

  it('brings back the dashboard period last chosen in this tab', () => {
    window.sessionStorage.setItem('sobro:dashboard-search', 'periode=90');
    renderLayout();

    expect(within(nav()).getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute('href', '/dashboard?periode=90');
    expect(within(sidebar()).getByRole('link', { name: 'FORTRANS Logistics, tableau de bord' })).toHaveAttribute('href', '/dashboard?periode=90');
  });

  it('collapses into a rail of icons, still named for screen readers, and remembers it', async () => {
    const user = userEvent.setup();
    const { unmount } = renderLayout();

    const toggle = within(sidebar()).getByRole('button', { name: 'Réduire le menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);

    expect(within(sidebar()).getByRole('button', { name: 'Déployer le menu' })).toHaveAttribute('aria-expanded', 'false');
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    expect(within(nav()).getByRole('link', { name: 'Bookings' })).toHaveAttribute('href', '/bookings');
    expect(within(sidebar()).getByRole('link', { name: /Mon profil/ })).toBeInTheDocument();
    expect(within(sidebar()).getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument();
    expect(window.localStorage.getItem('sobro:sidebar-collapsed')).toBe('1');

    unmount();
    renderLayout();
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true');
    await user.click(within(sidebar()).getByRole('button', { name: 'Déployer le menu' }));
    expect(sidebar()).toHaveAttribute('data-collapsed', 'false');
    expect(window.localStorage.getItem('sobro:sidebar-collapsed')).toBe('0');
  });

  it('goes back to the dashboard with the keys G then D', async () => {
    const user = userEvent.setup();
    renderLayout('/bookings');

    await user.keyboard('gd');
    expect(await screen.findByRole('heading', { name: 'Page tableau de bord' })).toBeInTheDocument();
  });

  it('ignores the shortcut while typing in a field, or with a modifier key', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/bookings" element={<input aria-label="Recherche" />} />
            <Route path="/dashboard" element={<h1>Page tableau de bord</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('textbox', { name: 'Recherche' }));
    await user.keyboard('gd');
    expect(screen.queryByRole('heading', { name: 'Page tableau de bord' })).toBeNull();

    await user.click(document.body);
    await user.keyboard('{Control>}g{/Control}d');
    expect(screen.queryByRole('heading', { name: 'Page tableau de bord' })).toBeNull();
  });

  it('shows the shortcut beside « Tableau de bord », hidden from screen readers', () => {
    renderLayout();

    // Dessiné en CSS (attribut) : le texte du lien reste « Tableau de bord ».
    const hint = within(nav()).getByRole('link', { name: 'Tableau de bord' }).querySelector('[data-shortcut="G D"]');
    expect(hint.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
