import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import ChangePasswordForm from '../ChangePasswordForm';

const { useChangePassword, mutateAsync } = vi.hoisted(() => ({ useChangePassword: vi.fn(), mutateAsync: vi.fn() }));
vi.mock('../../hooks/useAccount', () => ({ useChangePassword }));

beforeEach(() => {
  vi.clearAllMocks();
  useChangePassword.mockReturnValue({ mutateAsync, isPending: false });
});

const field = (label) => screen.getByLabelText(label);

async function fill(user, { current, next, confirm }, labels) {
  if (current !== undefined) await user.type(field(labels.current), current);
  if (next !== undefined) await user.type(field(labels.next), next);
  if (confirm !== undefined) await user.type(field(labels.confirm), confirm);
}

const FR = { current: 'Mot de passe actuel', next: 'Nouveau mot de passe', confirm: 'Confirmer le nouveau mot de passe', submit: 'Enregistrer le mot de passe' };
const EN = { current: 'Current password', next: 'New password', confirm: 'Confirm the new password', submit: 'Save the password' };

describe('ChangePasswordForm in French', () => {
  it('asks for the three passwords and checks them before sending', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await user.click(screen.getByRole('button', { name: FR.submit }));

    expect(await screen.findByText('Le mot de passe actuel est requis.')).toBeInTheDocument();
    expect(screen.getByText('Le nouveau mot de passe est requis.')).toBeInTheDocument();
    expect(screen.getByText('Confirmez le nouveau mot de passe.')).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('refuses a short password, one equal to the current, and two that differ', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Ancien-mdp-2026!', next: 'court', confirm: 'court' }, FR);
    await user.click(screen.getByRole('button', { name: FR.submit }));
    expect(await screen.findByText('Le nouveau mot de passe doit contenir au moins 12 caractères.')).toBeInTheDocument();

    await user.clear(field(FR.next));
    await user.type(field(FR.next), 'Ancien-mdp-2026!');
    await user.click(screen.getByRole('button', { name: FR.submit }));
    expect(await screen.findByText("Le nouveau mot de passe doit être différent de l'actuel.")).toBeInTheDocument();

    await user.clear(field(FR.next));
    await user.type(field(FR.next), 'Nouveau-mdp-2026!');
    await user.type(field(FR.confirm), 'x');
    await user.click(screen.getByRole('button', { name: FR.submit }));
    expect(await screen.findByText('Les deux mots de passe ne correspondent pas.')).toBeInTheDocument();
  });

  it('sends the passwords and empties the form on success', async () => {
    mutateAsync.mockResolvedValue({});
    const onSuccess = vi.fn();
    const user = userEvent.setup();
    render(<ChangePasswordForm onSuccess={onSuccess} />);

    await fill(user, { current: 'Ancien-mdp-2026!', next: 'Nouveau-mdp-2026!', confirm: 'Nouveau-mdp-2026!' }, FR);
    await user.click(screen.getByRole('button', { name: FR.submit }));

    expect(mutateAsync).toHaveBeenCalledWith({ current_password: 'Ancien-mdp-2026!', new_password: 'Nouveau-mdp-2026!' });
    expect(onSuccess).toHaveBeenCalled();
    expect(field(FR.current)).toHaveValue('');
  });

  it('puts the refusal « mot de passe actuel incorrect » under the right field', async () => {
    mutateAsync.mockRejectedValue(new Error('Le mot de passe actuel est incorrect.'));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Mauvais-mdp-2026!', next: 'Nouveau-mdp-2026!', confirm: 'Nouveau-mdp-2026!' }, FR);
    await user.click(screen.getByRole('button', { name: FR.submit }));

    expect(await screen.findByText('Le mot de passe actuel est incorrect.')).toBeInTheDocument();
    expect(field(FR.current)).toHaveAccessibleDescription('Le mot de passe actuel est incorrect.');
    expect(field(FR.current)).toHaveFocus();
  });

  it('shows any other failure above the button, with a clear fallback', async () => {
    mutateAsync.mockRejectedValue(new Error(''));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Ancien-mdp-2026!', next: 'Nouveau-mdp-2026!', confirm: 'Nouveau-mdp-2026!' }, FR);
    await user.click(screen.getByRole('button', { name: FR.submit }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Le mot de passe n’a pas pu être modifié. Réessayez.');
  });
});

describe('ChangePasswordForm in English', () => {
  beforeEach(async () => {
    await setLanguage('en');
  });

  it('is entirely in English, errors included', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(await screen.findByText('The current password is required.')).toBeInTheDocument();
    expect(screen.getByText('The new password is required.')).toBeInTheDocument();
    expect(screen.getByText('Confirm the new password.')).toBeInTheDocument();
  });

  it('checks length, difference and confirmation in English', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Old-password-2026!', next: 'short', confirm: 'short' }, EN);
    await user.click(screen.getByRole('button', { name: EN.submit }));
    expect(await screen.findByText('The new password must contain at least 12 characters.')).toBeInTheDocument();

    await user.clear(field(EN.next));
    await user.type(field(EN.next), 'Old-password-2026!');
    await user.click(screen.getByRole('button', { name: EN.submit }));
    expect(await screen.findByText('The new password must be different from the current one.')).toBeInTheDocument();

    await user.clear(field(EN.next));
    await user.type(field(EN.next), 'Brand-new-password-2026!');
    await user.type(field(EN.confirm), 'x');
    await user.click(screen.getByRole('button', { name: EN.submit }));
    expect(await screen.findByText('The two passwords do not match.')).toBeInTheDocument();
  });

  it('recognises the English refusal of the server and puts it under the current password', async () => {
    mutateAsync.mockRejectedValue(new Error('The current password is incorrect.'));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Wrong-password-2026!', next: 'Brand-new-password-2026!', confirm: 'Brand-new-password-2026!' }, EN);
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(await screen.findByText('The current password is incorrect.')).toBeInTheDocument();
    expect(field(EN.current)).toHaveAccessibleDescription('The current password is incorrect.');
    expect(field(EN.current)).toHaveFocus();
  });

  it('still recognises the French refusal (an answer sent before the language changed)', async () => {
    mutateAsync.mockRejectedValue(new Error('Le mot de passe actuel est incorrect.'));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Wrong-password-2026!', next: 'Brand-new-password-2026!', confirm: 'Brand-new-password-2026!' }, EN);
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(field(EN.current)).toHaveAccessibleDescription('Le mot de passe actuel est incorrect.');
  });

  it('falls back to a clear English message when the failure has none', async () => {
    mutateAsync.mockRejectedValue(new Error(''));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);

    await fill(user, { current: 'Old-password-2026!', next: 'Brand-new-password-2026!', confirm: 'Brand-new-password-2026!' }, EN);
    await user.click(screen.getByRole('button', { name: EN.submit }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The password could not be changed. Try again.');
  });

  it('shows the button as busy in English', () => {
    useChangePassword.mockReturnValue({ mutateAsync, isPending: true });
    render(<ChangePasswordForm />);

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });
});
