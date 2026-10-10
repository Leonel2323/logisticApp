import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBooking, useBookings, useBookingStats, useCreateBooking, useDeleteBooking, useShippingCompanies, useUpdateBooking } from '../useBookings';

const bookingService = vi.hoisted(() => ({
  getBookings: vi.fn(),
  getBookingById: vi.fn(),
  getBookingStats: vi.fn(),
  getShippingCompanies: vi.fn(),
  createBooking: vi.fn(),
  updateBooking: vi.fn(),
  deleteBooking: vi.fn(),
}));

vi.mock('../../services/bookingService', () => bookingService);

function setup(hook) {
  // Pas de délai entre les tentatives : on teste le nombre d'essais, pas l'attente.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate };
}

const notFound = () => Object.assign(new Error('Réservation introuvable.'), { status: 404 });
const serverError = () => Object.assign(new Error('Erreur interne du serveur.'), { status: 500 });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requêtes', () => {
  it('useBookings passes the filters to the API', async () => {
    bookingService.getBookings.mockResolvedValue({ bookings: [], pagination: {} });
    const { result } = setup(() => useBookings({ status: 'retard' }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(bookingService.getBookings).toHaveBeenCalledWith({ status: 'retard' });
  });

  it('useBooking does not query without an id', () => {
    const { result } = setup(() => useBooking(undefined));

    expect(result.current.fetchStatus).toBe('idle');
    expect(bookingService.getBookingById).not.toHaveBeenCalled();
  });

  it('a 404 is shown at once: no retry', async () => {
    bookingService.getBookingStats.mockRejectedValue(notFound());
    const { result } = setup(() => useBookingStats('999'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(bookingService.getBookingStats).toHaveBeenCalledTimes(1);
  });

  it('other errors are retried (3 retries)', async () => {
    bookingService.getBookingById.mockRejectedValue(serverError());
    const { result } = setup(() => useBooking('7'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(bookingService.getBookingById).toHaveBeenCalledTimes(4);
  });

  it('useShippingCompanies loads the companies', async () => {
    bookingService.getShippingCompanies.mockResolvedValue(['MSC']);
    const { result } = setup(() => useShippingCompanies());

    await waitFor(() => expect(result.current.data).toEqual(['MSC']));
  });
});

describe('mutations — invalidation du cache', () => {
  it('create refreshes the lists', async () => {
    bookingService.createBooking.mockResolvedValue({ id: 9 });
    const { result, invalidate } = setup(() => useCreateBooking());

    await act(() => result.current.mutateAsync({ booking_number: 'BK1' }));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['bookings'] });
  });

  it('update refreshes the lists, the detail and the stats of this booking', async () => {
    bookingService.updateBooking.mockResolvedValue({ id: 7 });
    const { result, invalidate } = setup(() => useUpdateBooking());

    await act(() => result.current.mutateAsync({ id: '7', data: { end_date: '2026-01-01' } }));

    expect(bookingService.updateBooking).toHaveBeenCalledWith('7', { end_date: '2026-01-01' });
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([['bookings'], ['booking', '7'], ['booking-stats', '7']]);
  });

  it('delete refreshes the lists, and not on failure', async () => {
    bookingService.deleteBooking.mockRejectedValueOnce(Object.assign(new Error('409'), { status: 409 }));
    const { result, invalidate } = setup(() => useDeleteBooking());

    await act(() => result.current.mutateAsync(7).catch(() => {}));
    expect(invalidate).not.toHaveBeenCalled();

    bookingService.deleteBooking.mockResolvedValueOnce(null);
    await act(() => result.current.mutateAsync(7));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['bookings'] });
  });
});
