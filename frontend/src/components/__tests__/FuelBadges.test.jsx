import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AnomalyBadges, FuelVehicleLink } from '../FuelBadges';

const ANOMALIES = [
  { code: 'consommation_elevee', ratio: 2.3 },
  { code: 'prix_litre_eleve', ratio: 1.6 },
];

describe('AnomalyBadges', () => {
  it('renders nothing without anomaly (or for a role that does not receive them)', () => {
    const { container, rerender } = render(<AnomalyBadges anomalies={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AnomalyBadges anomalies={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each anomaly with its gap to the average', () => {
    render(<AnomalyBadges anomalies={ANOMALIES} />);

    const list = screen.getByRole('list', { name: 'Anomalies détectées' });
    expect(list).toHaveTextContent('Surconsommation ×2,3');
    expect(list).toHaveTextContent('Prix du litre ×1,6');
  });

  it('compact: one « Suspecte » badge, the details kept for screen readers and the tooltip', () => {
    render(<AnomalyBadges compact anomalies={ANOMALIES} />);

    const badge = screen.getByText('Suspecte');
    expect(badge.closest('[title]')).toHaveAttribute('title', 'Surconsommation ×2,3 · Prix du litre ×1,6');
    expect(screen.getByText(': Surconsommation ×2,3, Prix du litre ×1,6')).toHaveClass('sr-only');
  });
});

describe('FuelVehicleLink', () => {
  const renderLink = (vehicle) =>
    render(
      <MemoryRouter>
        <FuelVehicleLink vehicle={vehicle} />
      </MemoryRouter>
    );

  it('links an active vehicle to its page', () => {
    renderLink({ id: 7, plate_number: 'TRSRLT0018', is_deleted: false });
    expect(screen.getByRole('link', { name: 'TRSRLT0018' })).toHaveAttribute('href', '/vehicles/7');
  });

  it('keeps the plate of a deleted vehicle, without a dead link', () => {
    renderLink({ id: 8, plate_number: 'LT1234AB', is_deleted: true });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('LT1234AB')).toBeInTheDocument();
    expect(screen.getByText('(supprimé)')).toBeInTheDocument();
  });
});
