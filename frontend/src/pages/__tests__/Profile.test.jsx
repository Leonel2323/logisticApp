import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('Profile — mot de passe et accès', () => {
  it('lets the user change their password from the profile', async () => {
    const user = userEvent.setup();
    changePassword.mockResolvedValue({ message: 'Mot de passe modifié.' });
    renderPage();

    await user.type(screen.getByLabelText('Mot de passe actuel'), 'Ancien-mot-2026');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));

    expect(changePassword).toHaveBeenCalledWith({ current_password: 'Ancien-mot-2026', new_password: 'Port-de-Douala-2026!' });
    // Formulaire vidé après succès : aucun mot de passe ne reste affiché.
    expect(await screen.findByLabelText('Mot de passe actuel')).toHaveValue('');
  });

  it('lists what the user may do, in plain French, from the server permissions', () => {
    renderPage();

    const access = screen.getByRole('region', { name: 'Vos accès' });
    expect(within(access).getByText('Bookings').closest('li')).toHaveTextContent('Bookings consulter · créer');
    expect(within(access).getByText('Conteneurs').closest('li')).toHaveTextContent('Conteneurs consulter · marquer traité');
    expect(within(access).getByText('Import Excel')).toBeInTheDocument();
    expect(within(access).queryByText('Caisse')).not.toBeInTheDocument();
  });
});
