import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import * as bookingService from '../bookingService';

vi.mock('../api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const answer = (data) => ({ data: { success: true, data, error: null } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('bookingService', () => {
  it('lists the bookings with their filters', async () => {
    api.get.mockResolvedValue(answer({ bookings: [] }));

    await expect(bookingService.getBookings({ status: 'retard', page: 2 })).resolves.toEqual({ bookings: [] });
    expect(api.get).toHaveBeenCalledWith('/bookings', { params: { status: 'retard', page: 2 } });
    await bookingService.getBookings();
    expect(api.get).toHaveBeenLastCalledWith('/bookings', { params: {} });
  });

  it.each([
    ['getBookingById', [103], 'get', '/bookings/103'],
    ['getBookingStats', [103], 'get', '/bookings/103/stats'],
    ['getShippingCompanies', [], 'get', '/bookings/shipping-companies'],
    ['getBookingListStats', [], 'get', '/bookings/stats'],
  ])('%s reads %s', async (name, args, method, url) => {
    api[method].mockResolvedValue(answer({ ok: true }));

    await expect(bookingService[name](...args)).resolves.toEqual({ ok: true });
    expect(api[method]).toHaveBeenCalledWith(url);
  });

  it('creates, updates and deletes a booking', async () => {
    api.post.mockResolvedValue(answer({ id: 1 }));
    api.put.mockResolvedValue(answer({ id: 1, shipping_company: 'MSC' }));
    api.delete.mockResolvedValue(answer(null));

    await expect(bookingService.createBooking({ booking_number: 'BK1' })).resolves.toEqual({ id: 1 });
    expect(api.post).toHaveBeenCalledWith('/bookings', { booking_number: 'BK1' });
    await expect(bookingService.updateBooking(1, { shipping_company: 'MSC' })).resolves.toMatchObject({ shipping_company: 'MSC' });
    expect(api.put).toHaveBeenCalledWith('/bookings/1', { shipping_company: 'MSC' });
    await expect(bookingService.deleteBooking(1)).resolves.toBeNull();
    expect(api.delete).toHaveBeenCalledWith('/bookings/1');
  });

  it('sends a document to be read as a form, nothing being saved', async () => {
    api.post.mockResolvedValue(answer({ booking_number: 'BK1' }));
    const file = new File(['x'], 'booking.pdf', { type: 'application/pdf' });

    await expect(bookingService.readBookingDocument(file)).resolves.toEqual({ booking_number: 'BK1' });

    const [url, form] = api.post.mock.calls[0];
    expect(url).toBe('/bookings/import-document');
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('file')).toBe(file);
  });

  it('turns a server refusal into an Error carrying the message and the status', async () => {
    api.get.mockRejectedValue({ response: { status: 404, data: { error: 'Booking introuvable.' } } });

    await expect(bookingService.getBookingById(9)).rejects.toMatchObject({ message: 'Booking introuvable.', status: 404 });
  });
});
