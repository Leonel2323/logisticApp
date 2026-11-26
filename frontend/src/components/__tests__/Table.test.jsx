import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Table from '../Table';

const COLUMNS = [
  { key: 'container_number', label: 'N° conteneur' },
  { key: 'type', label: 'Type' },
  { key: 'actions', label: 'Actions', render: (row) => (row.done ? null : <button type="button">Traiter</button>) },
];
const DATA = [
  { id: 1, container_number: 'TCNU0000001', type: '40FT', done: false },
  { id: 2, container_number: 'TCNU0000002', type: '20FT', done: true },
];

describe('Table', () => {
  it('keeps table semantics (explicit roles survive the stacked mobile layout)', () => {
    render(<Table columns={COLUMNS} data={DATA} />);

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['N° conteneur', 'Type', 'Actions']);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell')).toHaveLength(3);
  });

  it('labels every cell with its column, shown when rows are stacked as cards on mobile', () => {
    render(<Table columns={COLUMNS} data={DATA} />);

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    expect(cells.map((td) => td.dataset.label)).toEqual(['N° conteneur', 'Type', 'Actions']);
    expect(cells[0]).toHaveTextContent('TCNU0000001');
  });

  // Texte secondaire des cellules en slate-500 : sur slate-100, il tombe à ~4,4:1 (WCAG 1.4.3 exige 4,5:1).
  // Le survol ne doit donc pas foncer le fond au-delà de slate-50 (relevé par axe-core, 2026-11-02).
  it('keeps secondary text readable on a hovered row (hover background no darker than slate-50)', () => {
    [true, false].forEach((stack) => {
      const { unmount } = render(<Table columns={COLUMNS} data={DATA} stack={stack} />);
      const row = screen.getAllByRole('row')[1].className;
      expect(row).toMatch(/hover:bg-slate-50(\s|$)/);
      expect(row).not.toMatch(/hover:bg-slate-[1-9]00/);
      unmount();
    });
  });

  it('can stay a compact table on mobile for short numeric tables (stack={false})', () => {
    render(<Table columns={COLUMNS} data={DATA} stack={false} />);

    // Pas de transformation en cartes : en-têtes visibles, lignes de tableau classiques.
    expect(screen.getAllByRole('rowgroup')[0].className).not.toMatch(/sr-only/);
    expect(screen.getAllByRole('row')[1].className).not.toMatch(/max-md:block/);
  });

  it('renders the empty and loading states across all columns', () => {
    const { rerender } = render(<Table columns={COLUMNS} data={[]} emptyMessage="Aucun conteneur." />);
    expect(screen.getByRole('cell', { name: 'Aucun conteneur.' })).toHaveAttribute('colspan', '3');

    rerender(<Table columns={COLUMNS} data={[]} loading />);
    expect(screen.getByRole('cell', { name: /Chargement/ })).toBeInTheDocument();
  });
});

describe('Table — alignement des nombres', () => {
  it('right-aligns the header and the cells of a numeric column only', () => {
    const columns = [
      { key: 'name', label: 'Nom' },
      { key: 'amount', label: 'Montant', align: 'right' },
    ];
    render(<Table columns={columns} data={[{ id: 1, name: 'A', amount: '99 600' }]} />);

    expect(screen.getByRole('columnheader', { name: 'Montant' })).toHaveClass('text-right');
    expect(screen.getByRole('columnheader', { name: 'Nom' })).toHaveClass('text-left');
    expect(screen.getByRole('cell', { name: '99 600' })).toHaveClass('md:text-right');
    expect(screen.getByRole('cell', { name: 'A' })).not.toHaveClass('md:text-right');
  });
});
