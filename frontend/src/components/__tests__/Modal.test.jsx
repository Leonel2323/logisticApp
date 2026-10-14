import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import Modal from '../Modal';

function Harness({ busy = false }) {
  const [open, setOpen] = useState(false);
  const fieldRef = useRef(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Ouvrir
      </button>
      <Modal open={open} title="Nouveau compte" description="Le compte devra changer son mot de passe." onClose={() => setOpen(false)} busy={busy} initialFocusRef={fieldRef}>
        <label htmlFor="nom">Nom</label>
        <input id="nom" ref={fieldRef} />
        <button type="button" onClick={() => setOpen(false)}>
          Fermer
        </button>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('is a labelled, described modal dialog that focuses the requested field', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    const dialog = screen.getByRole('dialog', { name: 'Nouveau compte' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Le compte devra changer son mot de passe.');
    expect(screen.getByLabelText('Nom')).toHaveFocus();
  });

  it('closes with Escape or a click outside, and gives the focus back', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Ouvrir' });

    await user.click(opener);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    await user.click(opener);
    await user.click(screen.getByTestId('modal-backdrop'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cannot be dismissed while an action is in progress', async () => {
    const user = userEvent.setup();
    render(<Harness busy />);

    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('modal-backdrop'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps the keyboard focus inside', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));
    const dialog = screen.getByRole('dialog');

    for (let i = 0; i < 4; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
