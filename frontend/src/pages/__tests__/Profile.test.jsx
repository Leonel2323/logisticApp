import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Profile from '../Profile';

const { useAuth, useUpdateProfile, useChangePassword, updateProfile, changePassword } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useUpdateProfile: vi.fn(),
  useChangePassword: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../hooks/useAccount', () => ({ useUpdateProfile, useChangePassword }));

const SUPERVISOR = {
  id: 2,
  email: 'superviseur@example.com',
  full_name: 'Awa Ndjock',
  role: 'supervisor',
  can_import: true,
  permissions: ['bookings:read', 'bookings:create', 'containers:read', 'containers:process', 'imports:create'],
};

function renderPage(user = SUPERVISOR) {
  useAuth.mockReturnValue({ user, permissions: user.permissions });
  return render(
    <MemoryRouter>
      <Profile />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useUpdateProfile.mockReturnValue({ mutateAsync: updateProfile, isPending: false });
  useChangePassword.mockReturnValue({ mutateAsync: changePassword, isPending: false });
});

describe('Profile — identité', () => {
  it('shows who is logged in: initials, name, email, role and delegation', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Mon profil' })).toBeInTheDocument();
    const identity = screen.getByRole('region', { name: 'Identité' });
    expect(within(identity).getByText('AN')).toBeInTheDocument();
    expect(within(identity).getByText('Awa Ndjock')).toBeInTheDocument();
    expect(within(identity).getByText('superviseur@example.com')).toBeInTheDocument();
    expect(within(identity).getByText('Superviseur')).toBeInTheDocument();
    expect(within(identity).getByText('Import Excel délégué')).toBeInTheDocument();
  });

  it('does not mention a delegation the user does not have', () => {
    renderPage({ ...SUPERVISOR, can_import: false });

    expect(screen.queryByText('Import Excel délégué')).not.toBeInTheDocument();
  });
});

describe('Profile — informations', () => {
  it('saves a new name (trimmed)', async () => {
    const user = userEvent.setup();
    updateProfile.mockResolvedValue({ ...SUPERVISOR, full_name: 'Awa Ndjock Mbarga' });
    renderPage();
    const field = screen.getByLabelText('Nom complet');

    await user.clear(field);
    await user.type(field, '  Awa Ndjock Mbarga ');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(updateProfile).toHaveBeenCalledWith({ full_name: 'Awa Ndjock Mbarga' });
  });

  it('keeps « Enregistrer » disabled until the name changes', async () => {
    const user = userEvent.setup();
    renderPage();
    const save = screen.getByRole('button', { name: 'Enregistrer' });

    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('Nom complet'), ' Mbarga');
    expect(save).toBeEnabled();
  });

  it('validates the name under the field', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.clear(screen.getByLabelText('Nom complet'));
    await user.type(screen.getByLabelText('Nom complet'), 'A');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getByLabelText('Nom complet')).toHaveAccessibleDescription(
      expect.stringContaining('Le nom complet doit contenir au moins 2 caractères.')
    );
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('shows the email read-only, with how to change it', () => {
    renderPage();

    const email = screen.getByLabelText('Adresse e-mail');
    expect(email).toHaveAttribute('readonly');
    expect(email).toHaveValue('superviseur@example.com');
    expect(email).toHaveAccessibleDescription("Pour changer d'adresse, contactez un administrateur.");
  });
});

// Administrateur : 15 modules, de quoi replier la liste sur mobile.
const ADMIN = {
  id: 1,
  email: 'admin@example.com',
  full_name: 'Administrateur',
  role: 'admin',
  can_import: false,
  permissions: [
    'bookings:read',
    'containers:read',
    'imports:create',
    'clients:read',
    'vehicles:read',
    'drivers:read',
    'fuel:read',
    'fuel:anomalies',
    'sales:read',
    'cash:read',
  ],
};

/** Grand écran simulé (≥ 1024 px) : sections empilées, sans onglets. */
function asDesktop() {
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

function renderAt(url, user = SUPERVISOR) {
  useAuth.mockReturnValue({ user, permissions: user.permissions });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/profil"
          element={
            <>
              <Profile />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

afterEach(() => {
  delete window.matchMedia;
});

describe('Profile — onglets sur mobile', () => {
  it('arranges the three sections as tabs, « Informations » first', () => {
    renderPage();

    const tabs = within(screen.getByRole('tablist', { name: 'Sections du profil' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Informations', 'Mot de passe', 'Accès3, 3 modules']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Informations' })).toBeVisible();
    expect(screen.queryByRole('tabpanel', { name: 'Mot de passe' })).not.toBeInTheDocument();
  });

  it('opens a tab on click and keeps it in the URL (shareable, back button)', async () => {
    const user = userEvent.setup();
    renderAt('/profil');

    await user.click(screen.getByRole('tab', { name: 'Mot de passe' }));

    expect(screen.getByRole('tab', { name: 'Mot de passe' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Mot de passe' })).toBeVisible();
    expect(screen.getByTestId('location')).toHaveTextContent('/profil?section=mot-de-passe');
  });

  it('moves between tabs with the arrow keys, Home and End (one tab stop)', async () => {
    const user = userEvent.setup();
    renderPage();

    const [infos, password, access] = screen.getAllByRole('tab');
    expect(infos).toHaveAttribute('tabindex', '0');
    expect(password).toHaveAttribute('tabindex', '-1');

    infos.focus();
    await user.keyboard('{ArrowRight}');
    expect(password).toHaveFocus();
    expect(password).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(access).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(infos).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(access).toHaveFocus();
    await user.keyboard('{Home}');
    expect(infos).toHaveFocus();
  });

  it('opens the tab named in the URL, and « Informations » for an unknown one', () => {
    const { unmount } = renderAt('/profil?section=acces');
    expect(screen.getByRole('tab', { name: /Accès/ })).toHaveAttribute('aria-selected', 'true');
    unmount();

    renderAt('/profil?section=inconnue');
    expect(screen.getByRole('tab', { name: 'Informations' })).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps what was typed when switching tabs', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('tab', { name: 'Mot de passe' }));
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'Ancien-mot-2026');
    await user.click(screen.getByRole('tab', { name: 'Informations' }));
    await user.click(screen.getByRole('tab', { name: 'Mot de passe' }));

    expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('Ancien-mot-2026');
  });

  it('lets the user change their password from its tab', async () => {
    const user = userEvent.setup();
    changePassword.mockResolvedValue({ message: 'Mot de passe modifié.' });
    renderPage();

    await user.click(screen.getByRole('tab', { name: 'Mot de passe' }));
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'Ancien-mot-2026');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));

    expect(changePassword).toHaveBeenCalledWith({ current_password: 'Ancien-mot-2026', new_password: 'Port-de-Douala-2026!' });
    // Formulaire vidé après succès : aucun mot de passe ne reste affiché.
    expect(await screen.findByLabelText('Mot de passe actuel')).toHaveValue('');
  });
});

describe('Profile — accès', () => {
  it('lists what the user may do, in plain French, from the server permissions', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('tab', { name: /Accès/ }));

    const access = screen.getByRole('tabpanel', { name: /Accès/ });
    const bookings = within(access).getByText('Bookings').closest('li');
    expect(within(bookings).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['consulter', 'créer']);
    expect(within(access).getByText('Conteneurs').closest('li')).toHaveTextContent('marquer traité');
    expect(within(access).getByText('Import Excel')).toBeInTheDocument();
    expect(within(access).queryByText('Caisse')).not.toBeInTheDocument();
    // Trois modules seulement : rien à replier.
    expect(within(access).queryByRole('button', { name: /Voir/ })).not.toBeInTheDocument();
  });

  it('shows the first four modules on mobile, the rest on demand', async () => {
    const user = userEvent.setup();
    renderAt('/profil?section=acces', ADMIN);

    const access = screen.getByRole('tabpanel', { name: /Accès/ });
    const modules = () => within(access).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(modules()).toEqual(['Bookings', 'Conteneurs', 'Import Excel', 'Clients']);

    const more = within(access).getByRole('button', { name: 'Voir les 5 autres accès' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);

    expect(modules()).toHaveLength(9);
    expect(modules()).toContain('Caisse');
    const less = within(access).getByRole('button', { name: 'Voir moins' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    expect(less).toHaveFocus();

    await user.click(less);
    expect(modules()).toHaveLength(4);
  });
});

describe('Profile — grand écran', () => {
  it('shows the three sections at once, without tabs nor folding', () => {
    asDesktop();
    renderPage(ADMIN);

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Informations' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Mot de passe' })).toBeVisible();
    const access = screen.getByRole('region', { name: 'Vos accès' });
    expect(within(access).getAllByRole('heading', { level: 3 })).toHaveLength(9);
    expect(within(access).queryByRole('button', { name: /Voir/ })).not.toBeInTheDocument();
  });
});
