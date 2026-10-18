import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { useHereAsReturn, useReturnTo } from '../useReturnTo';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => navigate }));

function at(entry) {
  function Wrapper({ children }) {
    return <MemoryRouter initialEntries={[entry]}>{children}</MemoryRouter>;
  }
  return Wrapper;
}

describe('useHereAsReturn', () => {
  it('describes the current page (path, query and its own state) as the place to come back to', () => {
    const { result } = renderHook(() => useHereAsReturn(), {
      wrapper: at({ pathname: '/bookings/7', search: '?tab=x', state: { from: '/bookings?status=retard' } }),
    });

    expect(result.current).toEqual({ to: '/bookings/7?tab=x', state: { from: '/bookings?status=retard' } });
  });
});

describe('useReturnTo', () => {
  it('returns to the page that triggered the form, with its state', () => {
    const returnTo = { to: '/clients/7', state: { from: '/clients?type=client' } };
    const { result } = renderHook(() => useReturnTo('/bookings'), { wrapper: at({ pathname: '/bookings/new', state: { returnTo } }) });

    result.current.goBack();

    expect(result.current.returnTo).toEqual(returnTo);
    expect(navigate).toHaveBeenCalledWith('/clients/7', { state: { from: '/clients?type=client' } });
  });

  it('falls back to the default page when the form was opened directly', () => {
    navigate.mockClear();
    const { result } = renderHook(() => useReturnTo('/bookings'), { wrapper: at('/bookings/new') });

    result.current.goBack();

    expect(navigate).toHaveBeenCalledWith('/bookings', { state: null });
  });

  it.each([['https://evil.example'], ['//evil.example'], [42], [null]])('ignores an unsafe or malformed target %p', (to) => {
    navigate.mockClear();
    const { result } = renderHook(() => useReturnTo('/clients'), { wrapper: at({ pathname: '/clients/new', state: { returnTo: { to } } }) });

    result.current.goBack();

    expect(navigate).toHaveBeenCalledWith('/clients', { state: null });
  });
});
