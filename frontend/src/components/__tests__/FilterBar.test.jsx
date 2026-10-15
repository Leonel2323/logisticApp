import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import FilterBar from '../FilterBar';

const FIELDS = [
  { key: 'search', label: 'Recherche', type: 'text', primary: true },
  { key: 'type', label: 'Type', type: 'select', options: [{ value: '40HC', label: '40HC' }] },
  { key: 'state', label: 'État', type: 'select', options: [{ value: 'PLEIN', label: 'Plein' }] },
];

function renderBar(props = {}) {
  return render(<FilterBar fields={FIELDS} filters={{}} onFilterChange={vi.fn()} onReset={vi.fn()} {...props} />);
}

describe('FilterBar', () => {
  it('shows every field and no toggle by default (other pages unchanged)', () => {
    renderBar();

    expect(screen.getByLabelText('Recherche')).toBeInTheDocument();
    expect(screen.getByLabelText('Type')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /filtres/i })).not.toBeInTheDocument();
  });

  it('draws a soft chevron instead of the dark native arrow, and an off-white reset button', () => {
    renderBar();

    const select = screen.getByLabelText('Type');
    expect(select).toHaveClass('appearance-none');
    expect(select.parentElement.querySelector('svg')).toHaveClass('text-slate-400');
    expect(screen.getByRole('button', { name: 'Réinitialiser' })).toHaveClass('bg-slate-50');
  });

  describe('collapsible (mobile)', () => {
    it('keeps the primary field visible and folds the others behind a toggle', () => {
      renderBar({ collapsible: true });

      const toggle = screen.getByRole('button', { name: 'Filtres' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const region = document.getElementById(toggle.getAttribute('aria-controls'));
      expect(region).toHaveClass('hidden', 'lg:contents');
      expect(region).toContainElement(screen.getByLabelText('Type'));
      expect(region).not.toContainElement(screen.getByLabelText('Recherche'));
    });

    it('opens and closes the folded filters', async () => {
      const user = userEvent.setup();
      renderBar({ collapsible: true });
      const toggle = screen.getByRole('button', { name: 'Filtres' });

      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(document.getElementById(toggle.getAttribute('aria-controls'))).toHaveClass('contents');

      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    });

    it('counts the active folded filters on the toggle, never the primary one', () => {
      renderBar({ collapsible: true, filters: { search: 'MSCU', type: '40HC', state: 'PLEIN' } });

      expect(screen.getByRole('button', { name: 'Filtres (2 actifs)' })).toBeInTheDocument();
    });

    it('shows « Réinitialiser » outside the folded part as soon as a filter is active', () => {
      renderBar({ collapsible: true, filters: { search: 'MSCU' } });

      const toggle = screen.getByRole('button', { name: 'Filtres' });
      const region = document.getElementById(toggle.getAttribute('aria-controls'));
      expect(screen.getAllByRole('button', { name: 'Réinitialiser' }).some((button) => !region.contains(button))).toBe(true);
    });

    it('limits a text filter to 100 characters, like the API', () => {
      renderBar({ collapsible: true });

      expect(screen.getByLabelText('Recherche')).toHaveAttribute('maxlength', '100');
    });

    it('uses the singular for one active filter', () => {
      renderBar({ collapsible: true, filters: { type: '40HC' } });

      expect(screen.getByRole('button', { name: 'Filtres (1 actif)' })).toBeInTheDocument();
    });
  });
});

describe('FilterBar — période', () => {
  const PERIOD = {
    key: 'period',
    type: 'period',
    label: 'Période',
    from: { key: 'date_from', label: 'Du', max: '2026-10-15' },
    to: { key: 'date_to', label: 'Au', min: '2026-10-01' },
  };

  it('groups the two native date pickers under one visible legend', () => {
    render(<FilterBar fields={[PERIOD]} filters={{ date_from: '2026-10-01' }} onFilterChange={vi.fn()} onReset={vi.fn()} />);

    expect(screen.getByRole('group', { name: 'Période' })).toBeInTheDocument();
    const from = screen.getByLabelText('Du');
    expect(from).toHaveAttribute('type', 'date');
    expect(from).toHaveValue('2026-10-01');
    expect(from).toHaveAttribute('max', '2026-10-15');
    expect(screen.getByLabelText('Au')).toHaveAttribute('min', '2026-10-01');
  });

  it('applies a complete date at once, and an emptied field as « no filter »', async () => {
    const onFilterChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterBar fields={[PERIOD]} filters={{ date_from: '2026-10-01' }} onFilterChange={onFilterChange} onReset={vi.fn()} />);

    await user.clear(screen.getByLabelText('Du'));
    expect(onFilterChange).toHaveBeenLastCalledWith('date_from', '');

    await user.type(screen.getByLabelText('Au'), '2026-10-31');
    expect(onFilterChange).toHaveBeenLastCalledWith('date_to', '2026-10-31');
  });

  it('counts a period as one active filter, whichever bound is set', () => {
    render(
      <FilterBar
        collapsible
        fields={[{ key: 'search', label: 'Recherche', type: 'text', primary: true }, PERIOD]}
        filters={{ date_from: '2026-10-01', date_to: '2026-10-31' }}
        onFilterChange={vi.fn()}
        onReset={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Filtres (1 actif)' })).toBeInTheDocument();
  });
});
