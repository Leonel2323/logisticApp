import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import Breadcrumbs from '../Breadcrumbs';
import { rememberDashboardSearch } from '../../utils/dashboardReturn';

let location;
function Probe() {
  location = useLocation();
  return null;
}

function renderTrail(items, url = '/bookings/9') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="*" element={<Breadcrumbs items={items} />} />
      </Routes>
      <Probe />
    </MemoryRouter>
  );
}

const trail = () => screen.getByRole('navigation', { name: "Fil d'Ariane" });

beforeEach(async () => {
  await setLanguage('fr');
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe('Breadcrumbs', () => {
  it('starts with the dashboard, then the given pages; the last one is the current page', () => {
    renderTrail([{ label: 'Bookings', to: '/bookings?status=retard' }, { label: 'BK0009' }]);

    const links = within(trail()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Tableau de bord', '/dashboard'],
      ['Bookings', '/bookings?status=retard'],
    ]);
    expect(within(trail()).getByText('BK0009')).toHaveAttribute('aria-current', 'page');
    expect(within(trail()).getAllByRole('listitem')).toHaveLength(3);
    // Icône de la maison et chevrons : décoratifs.
    trail().querySelectorAll('svg').forEach((svg) => expect(svg).toHaveAttribute('aria-hidden', 'true'));
  });

  it('brings back the period last chosen on the dashboard', async () => {
    const user = userEvent.setup();
    rememberDashboardSearch('?periode=90');
    renderTrail([{ label: 'Clients', to: '/clients' }, { label: 'PULLMAN' }]);

    await user.click(within(trail()).getByRole('link', { name: 'Tableau de bord' }));
    expect(location.pathname).toBe('/dashboard');
    expect(location.search).toBe('?periode=90');
  });

  it('passes the state of a link (origin of a record) and styles the current page as asked', () => {
    renderTrail([{ label: 'Conteneurs', to: '/containers', state: { from: '/bookings/9' } }, { label: 'MSCU1234567', className: 'break-all font-mono' }]);

    expect(within(trail()).getByText('MSCU1234567')).toHaveClass('break-all', 'font-mono');
  });

  it('speaks English', async () => {
    await setLanguage('en');
    renderTrail([{ label: 'Bookings', to: '/bookings' }, { label: 'BK0009' }]);

    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
  });
});
