import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import StatCard from '../StatCard';

describe('StatCard — variante code (fiche booking)', () => {
  it('keeps its group named by the code, with the code shown', () => {
    render(<StatCard code="QTE_BK" label="Quantité prévue" value={12} hint="3 types" />);

    const group = screen.getByRole('group', { name: 'QTE_BK' });
    expect(group).toHaveTextContent('Quantité prévue12QTE_BK');
    expect(group).toHaveTextContent('3 types');
  });
});

describe('StatCard — variante indicateur', () => {
  it('shows the label, the value and the hint in a named group', () => {
    render(<StatCard variant="kpi" label="Disponibles" value={22} hint="59 % de la flotte" icon={<svg data-testid="icon" />} tone="emerald" />);

    const group = screen.getByRole('group', { name: 'Disponibles : 22 (59 % de la flotte)' });
    expect(group).toHaveTextContent('Disponibles2259 % de la flotte');
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('acts as a quick filter: a toggle button announcing its state', async () => {
    const onClick = vi.fn();
    render(<StatCard variant="kpi" label="En mission" value={7} onClick={onClick} active />);

    const button = screen.getByRole('button', { name: 'En mission : 7' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('shows a skeleton while loading, without a misleading zero', () => {
    render(<StatCard variant="kpi" label="Total véhicules" value={0} loading />);

    const group = screen.getByRole('group', { name: 'Total véhicules : chargement…' });
    expect(group).toHaveAttribute('aria-busy', 'true');
    expect(group).not.toHaveTextContent('0');
  });
});
