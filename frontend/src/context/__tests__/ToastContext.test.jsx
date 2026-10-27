import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { ToastProvider, useToast } from '../ToastContext';

// Les erreurs et avertissements s'affichent dans une fenêtre qu'il faut valider ; un succès reste un
// retour bref, qui disparaît seul.

let api;
function Probe() {
  api = useToast();
  return <button type="button">Déclencheur</button>;
}
const setup = () => render(<ToastProvider><Probe /></ToastProvider>);
const trigger = (fn) => act(() => fn());

afterEach(() => {
  vi.useRealTimers();
});

describe('success: a brief confirmation', () => {
  it('shows a status with an icon, never a window, and disappears by itself', () => {
    vi.useFakeTimers();
    setup();

    trigger(() => api.showToast('Profil mis à jour.', 'success'));

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Profil mis à jour.');
    expect(status.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();

    act(() => vi.advanceTimersByTime(4100));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('can be dismissed with a named button', async () => {
    const user = userEvent.setup();
    setup();
    trigger(() => api.showToast('Enregistré.', 'success'));

    await user.click(screen.getByRole('button', { name: 'Fermer la notification' }));

    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('error: a window to acknowledge', () => {
  it('opens an alert dialog with the title, the message, a red button, and the focus on it', () => {
    setup();

    trigger(() => api.showToast('Le serveur est injoignable.', 'error'));

    const dialog = screen.getByRole('alertdialog', { name: 'Une erreur est survenue' });
    expect(dialog).toHaveAccessibleDescription('Le serveur est injoignable.');
    const confirm = within(dialog).getByRole('button', { name: 'Compris' });
    expect(confirm).toHaveFocus();
    expect(confirm.className).toContain('bg-red-600');
    expect(dialog.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('closes on the button and on Escape, and gives the focus back', async () => {
    const user = userEvent.setup();
    setup();
    screen.getByRole('button', { name: 'Déclencheur' }).focus();

    trigger(() => api.showToast('Échec.', 'error'));
    await user.click(screen.getByRole('button', { name: 'Compris' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Déclencheur' })).toHaveFocus();

    trigger(() => api.showToast('Échec encore.', 'error'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows the windows one at a time, in order, and ignores an identical message already waiting', async () => {
    const user = userEvent.setup();
    setup();

    trigger(() => {
      api.showToast('Première erreur.', 'error');
      api.showToast('Première erreur.', 'error');
      api.showToast('Seconde erreur.', 'error');
    });

    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription('Première erreur.');
    await user.click(screen.getByRole('button', { name: 'Compris' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription('Seconde erreur.');
    await user.click(screen.getByRole('button', { name: 'Compris' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('warning, information and explicit feedback', () => {
  it('a warning is an alert dialog with an amber button', () => {
    setup();

    trigger(() => api.showToast('Des lignes sont ignorées.', 'warning'));

    const dialog = screen.getByRole('alertdialog', { name: 'Attention' });
    expect(within(dialog).getByRole('button', { name: 'J’ai compris' }).className).toContain('bg-amber-700');
  });

  it('showFeedback opens a success window (green button) with its own title and button', () => {
    setup();

    trigger(() => api.showFeedback({ variant: 'success', title: 'Import terminé', message: '12 lignes importées.', confirmLabel: 'Voir le résultat' }));

    const dialog = screen.getByRole('dialog', { name: 'Import terminé' });
    expect(dialog).toHaveAccessibleDescription('12 lignes importées.');
    expect(within(dialog).getByRole('button', { name: 'Voir le résultat' }).className).toContain('bg-emerald-700');
  });

  it('an information window has a neutral button', () => {
    setup();

    trigger(() => api.showFeedback({ variant: 'info', message: 'Rien à signaler.' }));

    expect(within(screen.getByRole('dialog', { name: 'Information' })).getByRole('button', { name: 'OK' }).className).toContain('bg-slate-900');
  });
});

describe('language', () => {
  it('follows the interface language', async () => {
    await i18n.changeLanguage('en');
    setup();

    trigger(() => api.showToast('Server unreachable.', 'error'));

    expect(screen.getByRole('alertdialog', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument();
  });
});
