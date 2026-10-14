import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBookingSearch } from '../useBookingSearch';

const { useBookings, useBooking } = vi.hoisted(() => ({ useBookings: vi.fn(), useBooking: vi.fn() }));
vi.mock('../useBookings', () => ({ useBookings, useBooking }));
// Pas d'attente de frappe dans les tests : la valeur est prise telle quelle.
vi.mock('../useDebouncedValue', () => ({ useDebouncedValue: (value) => value }));

const BOOKING = { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING', client_name: 'WOURI LOGISTICS' };

beforeEach(() => {
  vi.clearAllMocks();
  useBookings.mockReturnValue({ data: { bookings: [BOOKING] }, isFetching: false });
  useBooking.mockReturnValue({ data: undefined });
});

describe('useBookingSearch', () => {
  it('searches the bookings on the server, 10 results at most', () => {
    const { result } = renderHook(() => useBookingSearch(''));

    act(() => result.current.onSearch('  ZU14 '));

    expect(useBookings).toHaveBeenLastCalledWith({ search: 'ZU14', limit: 10 });
  });

  it('offers the booking number, with its company and client as a hint', () => {
    const { result } = renderHook(() => useBookingSearch(''));

    expect(result.current.options).toEqual([{ value: '103', label: 'ZU1400003', hint: 'YANG MING · WOURI LOGISTICS' }]);
  });

  it('names the chosen booking even when it is not among the results', () => {
    useBooking.mockReturnValue({ data: BOOKING });
    const { result } = renderHook(() => useBookingSearch(103));

    expect(useBooking).toHaveBeenCalledWith('103');
    expect(result.current.selectedLabel).toBe('ZU1400003 — YANG MING — WOURI LOGISTICS');
  });

  it('does not load a booking when nothing is chosen', () => {
    renderHook(() => useBookingSearch(''));

    expect(useBooking).toHaveBeenCalledWith(null);
  });
});
