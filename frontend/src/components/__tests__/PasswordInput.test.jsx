import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PasswordInput from '../PasswordInput';
import PasswordStrength from '../PasswordStrength';

describe('PasswordInput', () => {
  it('is a labelled password field with the right autocomplete hint (password managers)', () => {
    render(<PasswordInput id="new" label="Nouveau mot de passe" autoComplete="new-password" />);

    const input = screen.getByLabelText('Nouveau mot de passe');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'new-password');
  });

  it('shows and hides the password with an accessible toggle', async () => {
    const user = userEvent.setup();
    render(<PasswordInput id="current" label="Mot de passe actuel" autoComplete="current-password" />);
    const input = screen.getByLabelText('Mot de passe actuel');
    const toggle = screen.getByRole('button', { name: 'Afficher le mot de passe' });

    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle).toHaveAttribute('aria-controls', input.id);
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Masquer le mot de passe' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('allows pasting (WCAG 2.2 accessible authentication)', async () => {
    const user = userEvent.setup();
    render(<PasswordInput id="p" label="Mot de passe" />);
    const input = screen.getByLabelText('Mot de passe');

    await user.click(input);
    await user.paste('Colle-depuis-le-gestionnaire');

    expect(input).toHaveValue('Colle-depuis-le-gestionnaire');
  });

  it('links its error and its hint to the field', () => {
    render(<PasswordInput id="p" label="Mot de passe" hint="12 caractères minimum" error="Le mot de passe est requis." />);
    const input = screen.getByLabelText('Mot de passe');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Le mot de passe est requis. 12 caractères minimum');
  });

  it('forwards its ref (react-hook-form register)', () => {
    const ref = vi.fn();
    render(<PasswordInput id="p" label="Mot de passe" ref={ref} />);

    expect(ref).toHaveBeenCalledWith(screen.getByLabelText('Mot de passe'));
  });
});

describe('PasswordStrength', () => {
  it('announces the level in words and lists each criterion with its state', () => {
    render(<PasswordStrength id="force" password="abcdefghijK1" />);

    expect(screen.getByRole('status')).toHaveTextContent('Robustesse : Moyen');
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '12 caractères minimum (respecté)',
      'Minuscules et majuscules (respecté)',
      'Au moins un chiffre (respecté)',
      'Au moins un symbole (non respecté)',
    ]);
  });

  it('warns when the password exceeds 72 bytes', () => {
    render(<PasswordStrength id="force" password={'é'.repeat(40)} />);

    expect(screen.getByText(/72 octets maximum/)).toBeInTheDocument();
  });

  it('shows nothing announced for an empty password', () => {
    render(<PasswordStrength id="force" password="" />);

    expect(screen.getByRole('status').textContent).toBe('');
  });
});
