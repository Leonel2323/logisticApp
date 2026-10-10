import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Layout from '../Layout';

const { useAuth, logout } = vi.hoisted(() => ({ useAuth: vi.fn(), logout: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));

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

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: { id: 1, role: 'admin' }, logout });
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
      'Bookings',
      'Conteneurs',
      'Clients',
      'Véhicules',
      'Chauffeurs',
      'Carburant',
      'Import Excel',
    ]);
  });

  it('shows « Import Excel » to administrators only', () => {
    useAuth.mockReturnValue({ user: { id: 2, role: 'operator' }, logout });
    renderLayout();

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).queryByRole('link', { name: 'Import Excel' })).not.toBeInTheDocument();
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
