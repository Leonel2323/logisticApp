import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChangePassword from '../ChangePassword';

const { useAuth, logout, mutateAsync, useChangePassword } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  logout: vi.fn(),
  mutateAsync: vi.fn(),
  useChangePassword: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../hooks/useAccount', () => ({ useChangePassword }));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/changer-mot-de-passe']}>
      <Routes>
        <Route path="/changer-mot-de-passe" element={<ChangePassword />} />
        <Route path="/dashboard" element={<h1>Tableau de bord</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

async function fill(user, { current = 'Temporaire-2026', next = 'Port-de-Douala-2026!', confirm = next } = {}) {
  if (current) await user.type(screen.getByLabelText('Mot de passe actuel'), current);
  if (next) await user.type(screen.getByLabelText('Nouveau mot de passe'), next);
  if (confirm) await user.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), confirm);
  await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ user: { id: 4, full_name: 'Test Exemple', email: 'lecteur@example.com' }, logout });
  useChangePassword.mockReturnValue({ mutateAsync, isPending: false });
});

describe('ChangePassword (mot de passe temporaire)', () => {
  it('explains why the change is required, with the account concerned', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Choisissez votre mot de passe' })).toBeInTheDocument();
    expect(screen.getByText(/mot de passe temporaire/)).toBeInTheDocument();
    expect(screen.getByText('lecteur@example.com')).toBeInTheDocument();
  });

  it('uses the right autocomplete hints so password managers can help', () => {
    renderPage();

    expect(screen.getByLabelText('Mot de passe actuel')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirmer le nouveau mot de passe')).toHaveAttribute('autocomplete', 'new-password');
  });

  it('checks the fields before sending, and focuses the first invalid one', async () => {
    const user = userEvent.setup();
    renderPage();

    await fill(user, { current: '', next: 'court', confirm: 'autre' });

    expect(screen.getByLabelText('Mot de passe actuel')).toHaveAccessibleDescription(expect.stringContaining('Le mot de passe actuel est requis.'));
    expect(screen.getByText('Le nouveau mot de passe doit contenir au moins 12 caractères.')).toBeInTheDocument();
    expect(screen.getByText('Les deux mots de passe ne correspondent pas.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mot de passe actuel')).toHaveFocus();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('refuses a new password identical to the temporary one', async () => {
    const user = userEvent.setup();
    renderPage();

    await fill(user, { current: 'Temporaire-2026', next: 'Temporaire-2026' });

    expect(screen.getByText("Le nouveau mot de passe doit être différent de l'actuel.")).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows the strength of the new password while typing', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Port-de-Douala-2026!');

    expect(screen.getByText('Robustesse : Excellent')).toBeInTheDocument();
  });

  it('saves and opens the dashboard', async () => {
    const user = userEvent.setup();
    mutateAsync.mockResolvedValue({ message: 'Mot de passe modifié.' });
    renderPage();

    await fill(user);

    expect(mutateAsync).toHaveBeenCalledWith({ current_password: 'Temporaire-2026', new_password: 'Port-de-Douala-2026!' });
    expect(await screen.findByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
  });

  it('puts a wrong current password error under that field', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValue(Object.assign(new Error('Le mot de passe actuel est incorrect.'), { status: 400 }));
    renderPage();

    await fill(user);

    const field = screen.getByLabelText('Mot de passe actuel');
    expect(await screen.findByText('Le mot de passe actuel est incorrect.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows any other failure above the button', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValue(new Error('Erreur interne du serveur.'));
    renderPage();

    await fill(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
  });

  it('lets the user log out instead', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }));

    expect(logout).toHaveBeenCalled();
  });
});
