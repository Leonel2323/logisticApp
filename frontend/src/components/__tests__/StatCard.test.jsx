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

  it('has a red tone for urgent figures (expired permits)', () => {
    render(<StatCard variant="kpi" label="Permis expirés" value={2} icon={<svg data-testid="icon" />} tone="red" />);

    expect(screen.getByTestId('icon').parentElement).toHaveClass('bg-red-50', 'text-red-600');
  });

  it('rings an active red card in red', () => {
    render(<StatCard variant="kpi" label="Permis expirés" value={2} tone="red" onClick={() => {}} active />);

    expect(screen.getByRole('button', { name: 'Permis expirés : 2' })).toHaveClass('ring-red-600');
  });

  // Teintes des types de client (mêmes que leurs badges) et de l'état « Vide ».
  it.each([
    ['sky', 'bg-sky-50', 'text-sky-600', 'ring-sky-600'],
    ['violet', 'bg-violet-50', 'text-violet-600', 'ring-violet-600'],
    ['teal', 'bg-teal-50', 'text-teal-600', 'ring-teal-600'],
  ])('has a %s tone, ringed in the same hue when active', (tone, background, text, ring) => {
    render(<StatCard variant="kpi" label="Clients" value={3} icon={<svg data-testid="icon" />} tone={tone} onClick={() => {}} active />);

    expect(screen.getByTestId('icon').parentElement).toHaveClass(background, text);
    expect(screen.getByRole('button', { name: 'Clients : 3' })).toHaveClass(ring);
  });

  it('falls back to the neutral tone for an unknown one', () => {
    render(<StatCard variant="kpi" label="X" value={1} icon={<svg data-testid="icon" />} tone="pink" />);

    expect(screen.getByTestId('icon').parentElement).toHaveClass('bg-slate-100');
  });

  it('takes a translated reading as its accessible name, in place of the French one', () => {
    render(<StatCard variant="kpi" label="All" value={12} hint="Excel and PDF" name="All: 12 (Excel and PDF)" onClick={() => {}} />);

    expect(screen.getByRole('button', { name: 'All: 12 (Excel and PDF)' })).toBeInTheDocument();
  });
});
