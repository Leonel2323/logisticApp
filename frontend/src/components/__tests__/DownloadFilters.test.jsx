import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import DownloadFilters from '../DownloadFilters';

function setup(props = {}) {
  const onChange = vi.fn();
  const view = render(<DownloadFilters filters={{}} total={8} onChange={onChange} {...props} />);
  return { onChange, ...view };
}

beforeEach(async () => {
  await setLanguage('fr');
});

describe('seule la recherche', () => {
  it('leaves the format and « Expire bientôt » to the cards: no module chip, no sort, no « Filtres » panel', () => {
    setup({ filters: { format: 'xlsx', expiring: true, search: 'mois' } });

    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Filtres/ })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Filtres actifs' })).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Effacer la recherche']);
  });
});

describe('recherche', () => {
  it('searches by name once the typing pauses, trimmed, and not letter by letter', async () => {
    const user = userEvent.setup();
    const { onChange } = setup();

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un téléchargement' }), '  retard ');

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('search', 'retard'));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('shows the search of the URL, and clears it with a named button', async () => {
    const user = userEvent.setup();
    const { onChange } = setup({ filters: { search: 'mois' } });

    const box = screen.getByRole('searchbox', { name: 'Rechercher un téléchargement' });
    expect(box).toHaveValue('mois');
    await user.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(box).toHaveValue('');
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('search', ''));
  });

  it('follows the URL when the filters are reset from outside', () => {
    const { rerender } = setup({ filters: { search: 'mois' } });
    expect(screen.getByRole('searchbox')).toHaveValue('mois');

    rerender(<DownloadFilters filters={{}} total={8} onChange={vi.fn()} />);

    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('announces the number of results politely while searching, and nothing otherwise', () => {
    const { rerender } = setup({ filters: { search: 'mois' }, total: 3 });
    expect(screen.getByRole('status')).toHaveTextContent('3 résultats');

    rerender(<DownloadFilters filters={{}} total={3} onChange={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});

describe('in English', () => {
  it('speaks English', async () => {
    await setLanguage('en');
    setup({ filters: { search: 'month' } });

    expect(screen.getByRole('searchbox', { name: 'Search a download' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('8 results');
  });
});
