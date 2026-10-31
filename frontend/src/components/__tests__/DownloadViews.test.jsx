import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import DownloadViews, { viewOf } from '../DownloadViews';

const VIEWS = { all: 12, xlsx: 9, pdf: 3, expiring: 2 };

function setup(props = {}) {
  const onSelect = vi.fn();
  const view = render(<DownloadViews counts={VIEWS} filters={{}} onSelect={onSelect} {...props} />);
  return { onSelect, ...view };
}

const cards = () => within(screen.getByRole('region', { name: 'Vues rapides' })).getAllByRole('button');
const card = (name) => within(screen.getByRole('region', { name: 'Vues rapides' })).getByRole('button', { name: new RegExp(`^${name} :`) });

beforeEach(async () => {
  await setLanguage('fr');
});

describe('viewOf', () => {
  it('names the view the filters show, and none for a mix the cards do not offer', () => {
    expect(viewOf({})).toBe('all');
    expect(viewOf({ format: 'xlsx' })).toBe('xlsx');
    expect(viewOf({ format: 'pdf', module: 'drivers', search: 'mois' })).toBe('pdf');
    expect(viewOf({ expiring: true })).toBe('expiring');
    expect(viewOf({ format: 'pdf', expiring: true })).toBeNull();
  });
});

describe('cartes de filtrage', () => {
  it('shows Tous, Excel, PDF and Expire bientôt with the numbers of the server, each with its icon and a reading in words', () => {
    setup();

    expect(cards().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Tous : 12 (Excel et PDF)',
      'Excel : 9 (75 % du total)',
      'PDF : 3 (25 % du total)',
      'Expire bientôt : 2 (Dans les 7 prochains jours)',
    ]);
    cards().forEach((button) => expect(button.querySelector('svg')).not.toBeNull());
  });

  it('marks the card of the current view, and only it', () => {
    setup({ filters: { format: 'pdf' } });

    expect(cards().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
  });

  it('marks no card when the URL mixes a format and « expire bientôt »', () => {
    setup({ filters: { format: 'pdf', expiring: true } });

    cards().forEach((button) => expect(button).toHaveAttribute('aria-pressed', 'false'));
  });

  it('selects a view, and a second click on an active card goes back to Tous', async () => {
    const user = userEvent.setup();
    const { onSelect, rerender } = setup();

    await user.click(card('Excel'));
    expect(onSelect).toHaveBeenLastCalledWith('xlsx');
    await user.click(card('Expire bientôt'));
    expect(onSelect).toHaveBeenLastCalledWith('expiring');

    rerender(<DownloadViews counts={VIEWS} filters={{ expiring: true }} onSelect={onSelect} />);
    await user.click(card('Expire bientôt'));
    expect(onSelect).toHaveBeenLastCalledWith('all');
    await user.click(card('Tous'));
    expect(onSelect).toHaveBeenLastCalledWith('all');
  });

  it('shows skeletons, never a false zero, while the numbers are not known', () => {
    setup({ counts: undefined });

    expect(cards().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Tous : chargement…',
      'Excel : chargement…',
      'PDF : chargement…',
      'Expire bientôt : chargement…',
    ]);
    expect(screen.queryByText('0')).toBeNull();
  });

  it('gives no share of an empty total', () => {
    setup({ counts: { all: 0, xlsx: 0, pdf: 0, expiring: 0 } });

    expect(card('Excel')).toHaveAttribute('aria-label', 'Excel : 0');
  });

  it('speaks English', async () => {
    await setLanguage('en');
    render(<DownloadViews counts={VIEWS} filters={{}} onSelect={vi.fn()} />);

    const region = screen.getByRole('region', { name: 'Quick views' });
    expect(within(region).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'All: 12 (Excel and PDF)',
      'Excel: 9 (75% of the total)',
      'PDF: 3 (25% of the total)',
      'Expires soon: 2 (Within the next 7 days)',
    ]);
  });
});
