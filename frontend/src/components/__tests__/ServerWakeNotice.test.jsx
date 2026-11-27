import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { createServerWake, SLOW_REQUEST_MS } from '../../services/serverWake';
import ServerWakeNotice from '../ServerWakeNotice';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function wakeUp(wake) {
  const id = wake.start();
  act(() => vi.advanceTimersByTime(SLOW_REQUEST_MS));
  return id;
}

describe('ServerWakeNotice', () => {
  it('keeps an empty live region while the server answers normally', () => {
    render(<ServerWakeNotice wake={createServerWake()} />);

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
  });

  it('tells the user the server is starting, then disappears once it answers', () => {
    const wake = createServerWake();
    render(<ServerWakeNotice wake={wake} />);

    const id = wakeUp(wake);
    expect(screen.getByRole('status')).toHaveTextContent('Le serveur démarre');
    expect(screen.getByRole('status')).toHaveTextContent('jusqu’à une minute');

    act(() => wake.finish(id, { reachedServer: true }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('speaks English when the interface is in English', async () => {
    vi.useRealTimers();
    await act(() => i18n.changeLanguage('en'));
    vi.useFakeTimers();
    const wake = createServerWake();
    render(<ServerWakeNotice wake={wake} />);

    wakeUp(wake);

    expect(screen.getByRole('status')).toHaveTextContent('The server is starting');
  });

  it('never blocks the page (no focus trap, clicks go through)', async () => {
    vi.useRealTimers();
    const wake = createServerWake();
    const onClick = vi.fn();
    render(
      <>
        <button type="button" onClick={onClick}>
          Continuer
        </button>
        <ServerWakeNotice wake={wake} />
      </>
    );
    wake.start();
    await act(() => new Promise((resolve) => setTimeout(resolve, SLOW_REQUEST_MS + 50)));

    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    await userEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(onClick).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continuer' })).toHaveFocus();
  });
});
