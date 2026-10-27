import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import Profile from '../Profile';

const { useAuth, useNotifications } = vi.hoisted(() => ({ useAuth: vi.fn(), useNotifications: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../hooks/useNotifications', () => ({ useNotifications }));

const SUPERVISOR = {
  id: 2,
  email: 'superviseur@example.com',
  full_name: 'Awa Ndjock',
  role: 'supervisor',
  is_active: true,
  can_import: true,
  must_change_password: false,
  permissions: ['bookings:read', 'containers:read', 'imports:create'],
};

function Probe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderPage(user = SUPERVISOR, url = '/profil') {
  useAuth.mockReturnValue({ user, permissions: user.permissions });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/profil" element={<Profile />} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useNotifications.mockReturnValue({ unreadCount: 0 });
});

describe('Profile — carte d’identité', () => {
  it('starts with a breadcrumb back to the dashboard', () => {
    renderPage();

    const trail = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(trail).getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute('href', '/dashboard');
    expect(within(trail).getByText('Mon profil')).toHaveAttribute('aria-current', 'page');
  });

  it('shows who is logged in: initials, name, role · email and the account status', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Mon profil' })).toBeInTheDocument();
    const identity = screen.getByRole('region', { name: 'Identité' });
    expect(within(identity).getByText('AN')).toBeInTheDocument();
    expect(within(identity).getByText('Awa Ndjock')).toBeInTheDocument();
    expect(within(identity).getByText('Superviseur · superviseur@example.com')).toBeInTheDocument();
    expect(within(identity).getByText('Compte actif')).toBeInTheDocument();
  });

  it('flags a temporary password instead of « Compte actif »', () => {
    renderPage({ ...SUPERVISOR, must_change_password: true });

    expect(screen.getByText('Mot de passe à changer')).toBeInTheDocument();
    expect(screen.queryByText('Compte actif')).not.toBeInTheDocument();
  });

  it('has a settings link to the personal information', () => {
    renderPage();

    expect(screen.getByRole('link', { name: 'Réglages du profil : informations personnelles' })).toHaveAttribute('href', '/profil/informations');
  });
});

describe('Profile — rubriques', () => {
  const list = () => screen.getByRole('list', { name: 'Rubriques du profil' });

  it('lists the six sections, each a link with its own address and subtitle', () => {
    renderPage();

    const links = within(list()).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/profil/informations',
      '/profil/securite',
      '/notifications',
      '/profil/compte',
      '/profil/telechargements',
      '/profil/acces',
    ]);
    expect(links.map((link) => link.querySelector('p')?.textContent)).toEqual([
      'Informations personnelles',
      'Sécurité',
      'Notifications',
      'Compte professionnel',
      'Mes téléchargements',
      'Mes accès',
    ]);
    expect(within(list()).getByText('Identité, e-mail et langue')).toBeInTheDocument();
    expect(within(list()).getByText('Mot de passe et connexion')).toBeInTheDocument();
    expect(within(list()).getByText('Rôle et statut du compte')).toBeInTheDocument();
  });

  it('puts a decorative icon on the left of every label', () => {
    renderPage();

    within(list())
      .getAllByRole('link')
      .forEach((link) => {
        const icons = link.querySelectorAll('svg[aria-hidden="true"]');
        // L'icône de la rubrique et le chevron.
        expect(icons.length).toBeGreaterThanOrEqual(2);
        expect(link.firstElementChild.querySelector('svg')).not.toBeNull();
      });
  });

  it('shows the unread notifications, read out in full', () => {
    useNotifications.mockReturnValue({ unreadCount: 3 });
    renderPage();

    const link = within(list()).getByRole('link', { name: /Notifications/ });
    expect(link).toHaveTextContent('3');
    expect(link).toHaveAccessibleName(expect.stringContaining('3 non lues'));
  });

  it('shows no badge without unread notifications', () => {
    renderPage();

    expect(within(list()).getByRole('link', { name: /Notifications/ })).not.toHaveTextContent(/\d/);
  });

  it('has no tabs and no form: each section opens its own page', () => {
    renderPage();

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nom complet')).not.toBeInTheDocument();
  });
});

describe('Profile — retour sur le hub', () => {
  it('gives the focus back to the section opened before, whatever the way back (breadcrumb, menu, browser)', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage();
    await user.click(screen.getByRole('link', { name: /^Sécurité/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('/profil/securite');
    unmount();

    renderPage();
    await waitFor(() => expect(screen.getByRole('link', { name: /^Sécurité/ })).toHaveFocus());
    window.sessionStorage.clear();
  });

  it('still gives the focus back when React runs the effects twice (StrictMode, development)', async () => {
    window.sessionStorage.setItem('sobro:profile-last-section', '/profil/acces');
    useAuth.mockReturnValue({ user: SUPERVISOR, permissions: SUPERVISOR.permissions });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/profil']}>
          <Routes>
            <Route path="/profil" element={<Profile />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>
    );

    await waitFor(() => expect(screen.getByRole('link', { name: /^Mes accès/ })).toHaveFocus());
    // Rendu une seule fois : une visite suivante ne reprend pas le focus.
    expect(window.sessionStorage.getItem('sobro:profile-last-section')).toBeNull();
  });

  it('leaves the focus alone on a first visit', async () => {
    window.sessionStorage.clear();
    renderPage();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Profile — anciens liens', () => {
  it.each([
    ['infos', '/profil/informations'],
    ['mot-de-passe', '/profil/securite'],
    ['acces', '/profil/acces'],
  ])('opens the page that replaced ?section=%s', (section, target) => {
    renderPage(SUPERVISOR, `/profil?section=${section}`);

    expect(screen.getByTestId('location')).toHaveTextContent(target);
  });

  it('ignores an unknown section and shows the hub', () => {
    renderPage(SUPERVISOR, '/profil?section=autre');

    expect(screen.getByRole('list', { name: 'Rubriques du profil' })).toBeInTheDocument();
  });
});

describe('Profile — in English', () => {
  beforeEach(async () => {
    await setLanguage('en');
  });

  it('shows the identity card and the sections in English', () => {
    renderPage({ ...SUPERVISOR, language: 'en' });

    expect(screen.getByRole('heading', { level: 1, name: 'My profile' })).toBeInTheDocument();
    const identity = screen.getByRole('region', { name: 'Identity' });
    expect(within(identity).getByText('Supervisor · superviseur@example.com')).toBeInTheDocument();
    expect(within(identity).getByText('Active account')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Profile sections' });
    expect(within(list).getByText('Personal information')).toBeInTheDocument();
    expect(within(list).getByText('Security')).toBeInTheDocument();
    expect(within(list).getByText('Professional account')).toBeInTheDocument();
    expect(within(list).getByText('My downloads')).toBeInTheDocument();
    expect(within(list).getByText('My access')).toBeInTheDocument();
  });
});
