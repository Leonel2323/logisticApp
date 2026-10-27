import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ConfirmStepDialog from '../ConfirmStepDialog';

const BASE = {
  open: true,
  title: 'Marquer MSCU1234567 comme traité ?',
  description: 'Aucun nouveau mouvement.',
  confirmLabel: 'Marquer traité',
  loadingLabel: 'Traitement…',
  cancelLabel: 'Annuler',
};

describe('ConfirmStepDialog', () => {
  it('puts the focus on the confirmation (a neutral step, nothing is destroyed)', () => {
    render(<ConfirmStepDialog {...BASE} onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Marquer traité' })).toHaveFocus();
  });

  it('confirms and cancels', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmStepDialog {...BASE} onConfirm={onConfirm} onCancel={onCancel} />);

    await userEvent.click(screen.getByRole('button', { name: 'Marquer traité' }));
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('blocks everything while loading', async () => {
    const onCancel = vi.fn();
    render(<ConfirmStepDialog {...BASE} loading onConfirm={() => {}} onCancel={onCancel} />);

    expect(screen.getByRole('button', { name: 'Traitement…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows the refusal of the server', () => {
    render(<ConfirmStepDialog {...BASE} error="Ce conteneur est déjà sur le parc." onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ce conteneur est déjà sur le parc.');
  });

  it('renders nothing when closed', () => {
    render(<ConfirmStepDialog {...BASE} open={false} onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
