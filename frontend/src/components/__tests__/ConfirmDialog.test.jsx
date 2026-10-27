import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '../ConfirmDialog';

function Harness({ loading = false, error, onConfirm = vi.fn(), onCancel }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Supprimer SOCAMAR
      </button>
      <ConfirmDialog
        open={open}
        title="Supprimer ce client ?"
        message="Le client « SOCAMAR » sera définitivement supprimé."
        confirmLabel="Supprimer"
        loading={loading}
        error={error}
        onConfirm={onConfirm}
        onCancel={() => {
          onCancel?.();
          setOpen(false);
        }}
      />
    </>
  );
}

async function openDialog(props) {
  render(<Harness {...props} />);
  await userEvent.click(screen.getByRole('button', { name: 'Supprimer SOCAMAR' }));
  return screen.getByRole('dialog', { name: 'Supprimer ce client ?' });
}

describe('ConfirmDialog', () => {
  it('is a labelled modal dialog described by its message', async () => {
    const dialog = await openDialog();

    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Le client « SOCAMAR » sera définitivement supprimé.');
  });

  it('focuses Cancel first: pressing Enter by reflex never destroys anything', async () => {
    const onConfirm = vi.fn();
    await openDialog({ onConfirm });

    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirms with the destructive button', async () => {
    const onConfirm = vi.fn();
    const dialog = await openDialog({ onConfirm });

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(dialog).toBeInTheDocument();
  });

  it('closes with Escape and gives the focus back to the button that opened it', async () => {
    await openDialog();

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer SOCAMAR' })).toHaveFocus();
  });

  it('keeps the keyboard focus inside the dialog', async () => {
    await openDialog();

    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Supprimer' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
  });

  it('cannot be dismissed while the action is in progress', async () => {
    const onCancel = vi.fn();
    await openDialog({ loading: true, onCancel });

    await userEvent.keyboard('{Escape}');

    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Suppression...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
  });

  it('announces the error returned by the action', async () => {
    await openDialog({ error: 'Impossible de supprimer le client : 3 booking(s) associé(s).' });

    expect(screen.getByRole('alert')).toHaveTextContent('3 booking(s) associé(s)');
  });

  it('is red with a warning icon by default (a deletion)', async () => {
    const dialog = await openDialog();

    expect(screen.getByRole('button', { name: 'Supprimer' }).className).toContain('bg-red-600');
    expect(dialog.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('takes the colour of its tone: amber to give up an entry, green to validate', async () => {
    const { rerender } = render(<ConfirmDialog open title="Abandonner la saisie ?" message="Perdue." confirmLabel="Abandonner" tone="warning" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Abandonner' }).className).toContain('bg-amber-700');

    rerender(<ConfirmDialog open title="Valider ?" message="Ok." confirmLabel="Valider" tone="success" onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Valider' }).className).toContain('bg-emerald-700');
  });
});
