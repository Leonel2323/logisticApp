import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import SessionUnavailable from '../SessionUnavailable';

describe('SessionUnavailable', () => {
  it('explains in plain French that the session is kept, never with a technical message', () => {
    render(<SessionUnavailable onRetry={vi.fn()} onLogout={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Serveur injoignable' })).toBeInTheDocument();
    expect(screen.getByText(/votre session est conservée/i)).toBeInTheDocument();
    expect(screen.queryByText(/network/i)).not.toBeInTheDocument();
  });

  it('retries, shows the attempt in progress and blocks a second click', async () => {
    const user = userEvent.setup();
    let resolve;
    const onRetry = vi.fn(() => new Promise((r) => { resolve = r; }));
    render(<SessionUnavailable onRetry={onRetry} onLogout={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Nouvelle tentative…' })).toBeDisabled();
    await resolve();
  });

  it('still lets the user log out (shared workstation)', async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    render(<SessionUnavailable onRetry={vi.fn()} onLogout={onLogout} />);

    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }));

    expect(onLogout).toHaveBeenCalled();
  });
});
