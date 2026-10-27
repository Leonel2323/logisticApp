import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StatusBadge from '../StatusBadge';

describe('StatusBadge — statuts de booking', () => {
  it.each([
    ['en_attente', 'En attente', 'bg-amber-50'],
    ['en_cours', 'En cours', 'bg-blue-50'],
    ['retard', 'En retard', 'bg-red-50'],
    ['cloture', 'Clôturé', 'bg-green-50'],
  ])('shows %s as « %s », with its own color', (status, label, color) => {
    render(<StatusBadge status={status} />);

    expect(screen.getByText(label)).toHaveClass(color);
  });

  it('never relies on the color alone: the label is always written', () => {
    render(<StatusBadge status="en_attente" />);
    expect(screen.getByText('En attente')).toBeVisible();
  });

  it('shows an unknown status as it is, in a neutral color', () => {
    render(<StatusBadge status="inconnu" />);
    expect(screen.getByText('inconnu')).toHaveClass('bg-slate-100');
  });

  it('can be reused with other labels and colors', () => {
    render(<StatusBadge status="x" colorMap={{ x: 'bg-teal-50' }} labelMap={{ x: 'Autre' }} />);
    expect(screen.getByText('Autre')).toHaveClass('bg-teal-50');
  });
});
