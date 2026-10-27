import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MovementBadge, ProcessingBadge } from '../ContainerBadges';

const formatDate = (value) => `le ${value.slice(0, 10)}`;

describe('MovementBadge', () => {
  it('shows an arrival as IN, in green, with its date and a sentence for screen readers', () => {
    render(<MovementBadge type="IN" at="2026-10-14T07:30:00.000Z" formatDate={formatDate} />);

    expect(screen.getByText('IN')).toBeInTheDocument();
    expect(screen.getByText('Dernier mouvement : arrivée sur le parc')).toHaveClass('sr-only');
    expect(screen.getByText('IN').parentElement).toHaveClass('bg-green-50');
    expect(screen.getByText('le 2026-10-14').closest('time')).toHaveAttribute('datetime', '2026-10-14T07:30:00.000Z');
  });

  it('shows an exit as OUT, in sky blue', () => {
    render(<MovementBadge type="OUT" at="2026-10-16T10:00:00.000Z" formatDate={formatDate} />);

    expect(screen.getByText('OUT').parentElement).toHaveClass('bg-sky-50');
    expect(screen.getByText('Dernier mouvement : sortie')).toBeInTheDocument();
  });

  it('explains the movement in a tooltip too', () => {
    render(<MovementBadge type="OUT" />);
    expect(screen.getByText('OUT').parentElement).toHaveAttribute('title', 'Sortie');
  });

  it('can hide the date, or lack one, without breaking', () => {
    const { rerender } = render(<MovementBadge type="IN" at="2026-10-14T07:30:00.000Z" formatDate={formatDate} showDate={false} />);
    expect(screen.queryByText('le 2026-10-14')).not.toBeInTheDocument();

    rerender(<MovementBadge type="IN" />);
    expect(screen.queryByRole('time')).not.toBeInTheDocument();
    expect(screen.getByText('IN')).toBeInTheDocument();
  });

  it('shows a dash for an unknown movement (older data)', () => {
    render(<MovementBadge type={undefined} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    render(<MovementBadge type="SIDEWAYS" />);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });
});

describe('ProcessingBadge', () => {
  it.each([
    [{ status: 'en_attente', is_processed: false }, 'En attente', 'bg-slate-100'],
    [{ status: 'en_cours', is_processed: false }, 'En cours', 'bg-blue-50'],
    [{ status: 'traite', is_processed: true }, 'Traité', 'bg-green-50'],
    [{ is_processed: true }, 'Traité', 'bg-green-50'],
    [{ is_processed: false }, 'En attente', 'bg-slate-100'],
  ])('shows %j as « %s », always with its label', (container, label, color) => {
    render(<ProcessingBadge container={container} />);
    expect(screen.getByText(label)).toHaveClass(color);
  });
});
