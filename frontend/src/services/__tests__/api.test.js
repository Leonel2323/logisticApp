import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import { unwrapResponse } from '../apiUtils';
import * as authService from '../authService';
import * as bookingService from '../bookingService';
import * as containerService from '../containerService';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

// Intercepteur de requête : le seul enregistré sur l'instance.
function runRequestInterceptor(config) {
  const [{ fulfilled }] = api.interceptors.request.handlers.filter(Boolean);
  return fulfilled(config);
}

describe('api — jeton JWT', () => {
  it('adds the Bearer token when the user is logged in', () => {
    localStorage.setItem('token', 'abc.def.ghi');

    const config = runRequestInterceptor({ headers: {} });

    expect(config.headers.Authorization).toBe('Bearer abc.def.ghi');
  });

  it('sends no Authorization header without a token', () => {
    const config = runRequestInterceptor({ headers: {} });

    expect(config.headers).not.toHaveProperty('Authorization');
  });
});

describe('unwrapResponse', () => {
  it('returns the `data` field of the { success, data, error } envelope', async () => {
    await expect(unwrapResponse(Promise.resolve({ data: { success: true, data: { id: 1 }, error: null } }))).resolves.toEqual({ id: 1 });
  });

  it('turns an API error into an Error carrying the French message and the HTTP status', async () => {
    const axiosError = { message: 'Request failed with status code 409', response: { status: 409, data: { error: 'Cette valeur existe déjà.' } } };

    await expect(unwrapResponse(Promise.reject(axiosError))).rejects.toMatchObject({
      message: 'Cette valeur existe déjà.',
      status: 409,
      data: { error: 'Cette valeur existe déjà.' },
    });
  });

  it('keeps the network error message when the server is unreachable', async () => {
    await expect(unwrapResponse(Promise.reject(new Error('Network Error')))).rejects.toMatchObject({
      message: 'Network Error',
      status: undefined,
    });
  });

  it('falls back to a generic French message', async () => {
    await expect(unwrapResponse(Promise.reject({}))).rejects.toThrow('Une erreur est survenue.');
  });
});

describe('services — routes appelées', () => {
  function stubApi() {
    const ok = Promise.resolve({ data: { data: 'ok' } });
    return {
      get: vi.spyOn(api, 'get').mockReturnValue(ok),
      post: vi.spyOn(api, 'post').mockReturnValue(ok),
      put: vi.spyOn(api, 'put').mockReturnValue(ok),
      del: vi.spyOn(api, 'delete').mockReturnValue(ok),
    };
  }

  it('authService targets the auth endpoints', async () => {
    const { get, post } = stubApi();

    await authService.login('admin@example.com', 'secret');
    await authService.register({ email: 'nouveau@example.com' });
    await authService.me();
    await authService.logout();

    expect(post.mock.calls).toEqual([
      ['/auth/login', { email: 'admin@example.com', password: 'secret' }],
      ['/auth/register', { email: 'nouveau@example.com' }],
      ['/auth/logout'],
    ]);
    expect(get).toHaveBeenCalledWith('/auth/me');
  });

  it('bookingService targets the bookings endpoints', async () => {
    const { get, post, put, del } = stubApi();

    await bookingService.getBookings({ status: 'retard' });
    await bookingService.getBookingById(7);
    await bookingService.getBookingStats(7);
    await bookingService.getShippingCompanies();
    await bookingService.createBooking({ booking_number: 'BK1' });
    await bookingService.updateBooking(7, { shipping_company: 'MSC' });
    await bookingService.deleteBooking(7);

    expect(get.mock.calls).toEqual([
      ['/bookings', { params: { status: 'retard' } }],
      ['/bookings/7'],
      ['/bookings/7/stats'],
      ['/bookings/shipping-companies'],
    ]);
    expect(post).toHaveBeenCalledWith('/bookings', { booking_number: 'BK1' });
    expect(put).toHaveBeenCalledWith('/bookings/7', { shipping_company: 'MSC' });
    expect(del).toHaveBeenCalledWith('/bookings/7');
  });

  it('containerService targets the containers endpoints', async () => {
    const { get, post, put, del } = stubApi();

    await containerService.getContainers({ booking_id: 7 });
    await containerService.getContainerById(5);
    await containerService.getContainerMovements(5);
    await containerService.createContainer({ container_number: 'TEST0000001' });
    await containerService.updateContainer(5, { state: 'VIDE' });
    await containerService.markContainerProcessed(5);
    await containerService.deleteContainer(5);

    expect(get.mock.calls).toEqual([
      ['/containers', { params: { booking_id: 7 } }],
      ['/containers/5'],
      ['/containers/5/movements'],
    ]);
    expect(post.mock.calls).toEqual([
      ['/containers', { container_number: 'TEST0000001' }],
      ['/containers/5/mark-processed', {}],
    ]);
    expect(put).toHaveBeenCalledWith('/containers/5', { state: 'VIDE' });
    expect(del).toHaveBeenCalledWith('/containers/5');
  });
});
