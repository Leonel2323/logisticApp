import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import OriginLink from '../OriginLink';

function Target() {
  const location = useLocation();
  return <p data-testid="state">{JSON.stringify(location.state)}</p>;
}

function renderAt(entry, link) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/bookings/:id" element={link} />
        <Route path="/clients/:id" element={<Target />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('OriginLink', () => {
  it('tells the opened page where it comes from (address and its own state)', async () => {
    renderAt({ pathname: '/bookings/7', search: '?x=1', state: { from: '/bookings?status=retard' } }, <OriginLink to="/clients/4">Client</OriginLink>);

    await userEvent.click(screen.getByRole('link', { name: 'Client' }));

    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/bookings/7?x=1', fromState: { from: '/bookings?status=retard' } });
  });

  it('keeps an explicit state when one is given', async () => {
    renderAt('/bookings/7', <OriginLink to="/clients/4" state={{ from: '/clients?type=imp_exp' }}>Client</OriginLink>);

    await userEvent.click(screen.getByRole('link', { name: 'Client' }));

    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/clients?type=imp_exp' });
  });

  it('forwards its ref and attributes to the link', () => {
    const ref = createRef();
    renderAt('/bookings/7', <OriginLink ref={ref} to="/clients/4" className="lien" aria-label="Voir le client">Client</OriginLink>);

    expect(ref.current).toBe(screen.getByRole('link', { name: 'Voir le client' }));
    expect(ref.current).toHaveClass('lien');
    expect(ref.current).toHaveAttribute('href', '/clients/4');
  });
});
