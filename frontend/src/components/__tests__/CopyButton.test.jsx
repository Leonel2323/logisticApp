import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CopyButton from '../CopyButton';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CopyButton', () => {
  it('copies the text and confirms it to screen readers', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<CopyButton text="Temporaire-2026!" label="Copier le mot de passe" />);

    await user.click(screen.getByRole('button', { name: 'Copier le mot de passe' }));

    expect(writeText).toHaveBeenCalledWith('Temporaire-2026!');
    expect(screen.getByRole('status')).toHaveTextContent('Copié dans le presse-papiers.');
  });

  it('selects the text for a manual copy when the browser refuses the clipboard', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refusé'));
    render(
      <>
        <input id="mdp" readOnly defaultValue="Temporaire-2026!" />
        <CopyButton text="Temporaire-2026!" label="Copier le mot de passe" selectTargetId="mdp" />
      </>
    );
    const field = screen.getByRole('textbox');
    const select = vi.spyOn(field, 'select');

    await user.click(screen.getByRole('button', { name: 'Copier le mot de passe' }));

    expect(select).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('le texte est sélectionné, utilisez Ctrl+C');
  });

  it('still explains the refusal when there is no field to select', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refusé'));
    render(<CopyButton text="Temporaire-2026!" label="Copier le mot de passe" />);

    await user.click(screen.getByRole('button', { name: 'Copier le mot de passe' }));

    expect(screen.getByRole('status')).toHaveTextContent('Copie automatique impossible');
  });

  it('never claims a selection that did not happen (compact button, clipboard refused)', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refusé'));
    render(<CopyButton compact text="MSCU1234567" label="Copier le numéro MSCU1234567" />);

    await user.click(screen.getByRole('button', { name: 'Copier le numéro MSCU1234567' }));

    expect(screen.getByRole('status')).toHaveTextContent('Copie automatique impossible : copiez le texte à la main.');
  });

  it('clears the confirmation after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<CopyButton text="x" label="Copier" />);

    await user.click(screen.getByRole('button', { name: 'Copier' }));
    expect(screen.getByRole('status')).toHaveTextContent('Copié');
    await act(() => vi.advanceTimersByTimeAsync(4100));

    expect(screen.getByRole('status').textContent).toBe('');
    vi.useRealTimers();
  });
});
