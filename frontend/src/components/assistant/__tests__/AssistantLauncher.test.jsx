import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import AssistantLauncher, { PROXIMITY_PX } from '../AssistantLauncher';

// jsdom ne calcule aucune mise en page : le bouton est placé à (500, 500), 56 px de côté.
function placeButton(button) {
  button.getBoundingClientRect = () => ({ left: 472, right: 528, top: 472, bottom: 528, width: 56, height: 56 });
}

function movePointer(x, y, pointerType = 'mouse') {
  act(() => {
    const event = new Event('pointermove', { bubbles: true });
    Object.assign(event, { clientX: x, clientY: y, pointerType });
    window.dispatchEvent(event);
  });
}

describe('AssistantLauncher', () => {
  it('is a named button that opens the dialog', async () => {
    const onOpen = vi.fn();
    render(<AssistantLauncher open={false} onOpen={onOpen} />);

    const button = screen.getByRole('button', { name: 'Ouvrir l’assistant' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.setup().click(button);

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('floats fixed in the bottom-right corner, above the page and below the panel', () => {
    render(<AssistantLauncher open={false} onOpen={() => {}} />);

    const wrapper = screen.getByRole('button').parentElement;
    expect(wrapper).toHaveClass('fixed', 'bottom-4', 'right-4', 'z-40', 'print:hidden');
  });

  it('shakes when the pointer comes close, and stops when it leaves', () => {
    render(<AssistantLauncher open={false} onOpen={() => {}} />);
    const button = screen.getByRole('button');
    placeButton(button);

    expect(button).not.toHaveAttribute('data-near');
    movePointer(500 + 28 + PROXIMITY_PX - 10, 500);
    expect(button).toHaveAttribute('data-near', 'true');

    movePointer(100, 100);
    expect(button).not.toHaveAttribute('data-near');
  });

  it('ignores touch pointers (no hover on a phone)', () => {
    render(<AssistantLauncher open={false} onOpen={() => {}} />);
    const button = screen.getByRole('button');
    placeButton(button);

    movePointer(500, 500, 'touch');

    expect(button).not.toHaveAttribute('data-near');
  });

  it('shows its label on keyboard focus instead of shaking', () => {
    render(<AssistantLauncher open={false} onOpen={() => {}} />);
    const button = screen.getByRole('button');

    fireEvent.focus(button);

    expect(button).not.toHaveAttribute('data-near');
    expect(screen.getByText('Assistant FORTRANS')).toBeInTheDocument();
  });
});
