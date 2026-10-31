import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import FilterCards from '../billing/FilterCards';

const CARDS = [
  { value: '', label: 'Tous', tone: 'slate' },
  { value: 'ouvert', label: 'Ouverts', tone: 'sky' },
  { value: 'facture', label: 'Facturés', tone: 'emerald' },
  { value: 'annule', label: 'Annulés', tone: 'slate' },
];
const COUNTS = { total: 8, ouvert: 5, facture: 2, annule: 1 };
const onSelect = vi.fn();

const renderCards = (props = {}) =>
  render(<FilterCards label="Filtrer les dossiers par statut" cards={CARDS} counts={COUNTS} selected="" onSelect={onSelect} {...props} />);

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('fr');
});

describe('FilterCards — cartes de filtrage', () => {
  it('shows each count with its share of the total, in a named group of toggle buttons', () => {
    renderCards();
    expect(screen.getByRole('region', { name: 'Filtrer les dossiers par statut' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tous : 8' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Ouverts : 5 (63 % du total)' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Annulés : 1 (13 % du total)' })).toBeInTheDocument();
  });

  it('applies a card, and a second click on the active card comes back to all', async () => {
    const { rerender } = renderCards();
    await userEvent.click(screen.getByRole('button', { name: /^Facturés/ }));
    expect(onSelect).toHaveBeenLastCalledWith('facture');

    rerender(<FilterCards label="Filtrer les dossiers par statut" cards={CARDS} counts={COUNTS} selected="facture" onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: /^Facturés/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Tous/ })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: /^Facturés/ }));
    expect(onSelect).toHaveBeenLastCalledWith('');
    await userEvent.click(screen.getByRole('button', { name: /^Tous/ }));
    expect(onSelect).toHaveBeenLastCalledWith('');
  });

  it('gives no share when the total is zero', () => {
    renderCards({ counts: { total: 0, ouvert: 0, facture: 0, annule: 0 } });
    expect(screen.getByRole('button', { name: 'Ouverts : 0' })).toBeInTheDocument();
  });

  it('shows a skeleton while loading (never a false zero) and a dash when unavailable', () => {
    const { unmount } = renderCards({ counts: undefined, loading: true });
    expect(screen.getByRole('button', { name: 'Ouverts : chargement…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    unmount();

    renderCards({ counts: undefined });
    expect(screen.getByRole('button', { name: 'Ouverts : indisponible' })).toHaveTextContent('—');
  });

  it('speaks English with the interface', async () => {
    await i18n.changeLanguage('en');
    renderCards({ cards: [{ value: '', label: 'All', tone: 'slate' }, { value: 'ouvert', label: 'Open', tone: 'sky' }] });
    expect(screen.getByRole('button', { name: 'Open: 5 (63% of total)' })).toBeInTheDocument();
    await i18n.changeLanguage('fr');
  });
});
