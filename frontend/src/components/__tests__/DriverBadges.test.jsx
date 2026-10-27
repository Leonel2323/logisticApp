import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CategoryTag, DriverAvatar, DriverLink, DriverReasonTag, DriverStatusBadge, PermitBadge } from '../DriverBadges';

const TODAY = '2026-10-14';

describe('DriverStatusBadge', () => {
  it('writes the status in French with a dot, green for active and grey for inactive', () => {
    const { rerender } = render(<DriverStatusBadge status="actif" />);
    expect(screen.getByText('Actif').closest('span.rounded-full')).toHaveClass('bg-emerald-50');

    rerender(<DriverStatusBadge status="inactif" />);
    expect(screen.getByText('Inactif').closest('span.rounded-full')).toHaveClass('bg-slate-100');
  });
});

describe('DriverReasonTag', () => {
  it('names the reason of a driver out of service, for screen readers too', () => {
    render(<DriverReasonTag driver={{ status: 'inactif', status_reason: 'mise_a_pied' }} />);

    const tag = screen.getByText('Mise à pied').closest('[data-reason]');
    expect(tag).toHaveAttribute('data-reason', 'mise_a_pied');
    expect(tag).toHaveTextContent('Motif : Mise à pied');
  });

  it('marks the expired permit in red: it is automatic and must be renewed', () => {
    render(<DriverReasonTag driver={{ status: 'inactif', status_reason: 'permis_expire' }} />);

    expect(screen.getByText('Permis expiré').closest('[data-reason]')).toHaveClass('text-red-700');
  });

  it('shows nothing for a driver in service', () => {
    const { container } = render(<DriverReasonTag driver={{ status: 'actif', status_reason: null }} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('PermitBadge', () => {
  it.each([
    ['2027-06-30', 'valid', 'Valide', 'bg-emerald-50'],
    ['2026-11-13', 'soon', 'Dans 30 j', 'bg-amber-50'],
    ['2026-10-14', 'soon', "Expire aujourd'hui", 'bg-amber-50'],
    ['2026-10-13', 'expired', 'Expiré', 'bg-red-50'],
    [null, 'none', 'Non renseigné', 'bg-slate-100'],
  ])('renders %s as %s (%s)', (expiry, state, label, tone) => {
    render(<PermitBadge expiry={expiry} today={TODAY} />);

    const badge = screen.getByText(label).closest('[data-state]');
    expect(badge).toHaveAttribute('data-state', state);
    expect(badge).toHaveClass(tone);
  });

  it('is read as « Permis : … » so the short label keeps its meaning', () => {
    render(<PermitBadge expiry="2026-10-13" today={TODAY} />);

    expect(screen.getByText('Permis :', { exact: false })).toHaveClass('sr-only');
  });

  it('gives the full wording in a tooltip, and none without a date', () => {
    const { rerender } = render(<PermitBadge expiry="2026-10-20" today={TODAY} />);
    expect(screen.getByText('Dans 6 j').closest('[data-state]')).toHaveAttribute('title', 'Expire le 20/10/2026 (dans 6 jours)');

    rerender(<PermitBadge expiry={null} today={TODAY} />);
    expect(screen.getByText('Non renseigné').closest('[data-state]')).not.toHaveAttribute('title');
  });

  it('never relies on color alone: an icon accompanies every state', () => {
    const { container } = render(<PermitBadge expiry="2026-10-13" today={TODAY} />);

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('CategoryTag', () => {
  it('shows the category, read as « Catégorie C »', () => {
    render(<CategoryTag category="C" />);

    const prefix = screen.getByText('Catégorie');
    expect(prefix).toHaveClass('sr-only');
    expect(prefix.closest('span.rounded-md')).toHaveTextContent('Catégorie C');
  });

  it('shows a dash without category', () => {
    render(<CategoryTag category={null} />);

    expect(screen.getByText('—')).toBeInTheDocument();
  });
});

describe('DriverAvatar', () => {
  it('shows the initials, hidden from screen readers (the name is always written beside)', () => {
    render(<DriverAvatar driver={{ first_name: 'Jean', last_name: 'Mbarga' }} />);

    expect(screen.getByText('JM')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('DriverLink', () => {
  it('links the full name to the detail with the list to come back to', () => {
    render(
      <MemoryRouter>
        <DriverLink driver={{ id: 4, first_name: 'Jean', last_name: 'Mbarga' }} state={{ from: '/drivers' }} />
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Jean Mbarga' })).toHaveAttribute('href', '/drivers/4');
  });
});
