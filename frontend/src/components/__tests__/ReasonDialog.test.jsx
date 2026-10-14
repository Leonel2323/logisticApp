import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import ReasonDialog from '../ReasonDialog';

function Harness({ onConfirm = vi.fn(), loading = false, error = null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Ouvrir
      </button>
      <ReasonDialog
        open={open}
        title="Annuler le traitement ?"
        description="Le conteneur MSCU0000001 redeviendra « à traiter »."
        label="Motif de l'annulation"
        confirmLabel="Annuler le traitement"
        loading={loading}
        error={error}
        onConfirm={onConfirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

describe('ReasonDialog', () => {
  it('is a labelled modal dialog that focuses the reason field', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    const dialog = screen.getByRole('dialog', { name: 'Annuler le traitement ?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Le conteneur MSCU0000001 redeviendra « à traiter ».');
    expect(screen.getByLabelText("Motif de l'annulation")).toHaveFocus();
  });

  it('requires a reason of at least 3 characters, shown under the field', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    await user.type(screen.getByLabelText("Motif de l'annulation"), ' a ');
    await user.click(screen.getByRole('button', { name: 'Annuler le traitement' }));

    expect(onConfirm).not.toHaveBeenCalled();
    const field = screen.getByLabelText("Motif de l'annulation");
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('Indiquez un motif d’au moins 3 caractères.'));
    expect(field).toHaveFocus();
  });

  it('sends the trimmed reason', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    await user.type(screen.getByLabelText("Motif de l'annulation"), '  Mauvais conteneur scanné  ');
    await user.click(screen.getByRole('button', { name: 'Annuler le traitement' }));

    expect(onConfirm).toHaveBeenCalledWith('Mauvais conteneur scanné');
  });

  it('counts the characters against the 500 limit', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    await user.type(screen.getByLabelText("Motif de l'annulation"), 'Erreur');

    expect(screen.getByText('6 / 500')).toBeInTheDocument();
    expect(screen.getByLabelText("Motif de l'annulation")).toHaveAttribute('maxlength', '500');
  });

  it('closes with Escape or « Retour » and gives the focus back to the button that opened it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Ouvrir' });

    await user.click(opener);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the keyboard focus inside the dialog', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));
    const dialog = screen.getByRole('dialog');

    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('shows the server error in the dialog and blocks double submission while sending', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness loading />);
    await user.click(screen.getByRole('button', { name: 'Ouvrir' }));

    expect(screen.getByRole('button', { name: 'Envoi…' })).toBeDisabled();

    rerender(<Harness error="Ce conteneur n'est pas marqué comme traité." />);
    expect(screen.getByRole('alert')).toHaveTextContent("Ce conteneur n'est pas marqué comme traité.");
  });
});
