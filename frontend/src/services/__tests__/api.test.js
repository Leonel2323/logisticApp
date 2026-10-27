import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import api, { setUnauthorizedHandler } from '../api';
import { unwrapResponse } from '../apiUtils';
import * as authService from '../authService';
import * as bookingService from '../bookingService';
import * as clientService from '../clientService';
import * as containerService from '../containerService';
import * as userService from '../userService';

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

describe('api — session expirée ou compte désactivé (401)', () => {
  // Intercepteur de réponse : le seul enregistré sur l'instance.
  function rejectWith(error) {
    const [{ rejected }] = api.interceptors.response.handlers.filter(Boolean);
    return rejected(error);
  }
  const unauthorized = (url) => ({ config: { url }, response: { status: 401, data: { error: 'Token invalide ou expiré.' } } });

  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it('notifies the session handler once, and still rejects for the caller', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    localStorage.setItem('token', 'expiré');

    await expect(rejectWith(unauthorized('/bookings'))).rejects.toMatchObject({ response: { status: 401 } });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('ignores a failed login (wrong password is not an expired session)', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    localStorage.setItem('token', 'ancien');

    await expect(rejectWith(unauthorized('/auth/login'))).rejects.toBeDefined();
    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores a 401 when nobody is logged in, and any other status', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);

    await expect(rejectWith(unauthorized('/bookings'))).rejects.toBeDefined();
    localStorage.setItem('token', 'valide');
    await expect(rejectWith({ config: { url: '/bookings' }, response: { status: 403 } })).rejects.toBeDefined();
    await expect(rejectWith(new Error('Network Error'))).rejects.toThrow('Network Error');
    expect(handler).not.toHaveBeenCalled();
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

  it('explains in French that the server is unreachable (axios says "Network Error")', async () => {
    const networkError = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', request: {} });

    await expect(unwrapResponse(Promise.reject(networkError))).rejects.toMatchObject({
      message: 'Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.',
      status: undefined,
    });
  });

  it('explains in French that the server took too long to answer', async () => {
    const timeout = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED', request: {} });

    await expect(unwrapResponse(Promise.reject(timeout))).rejects.toThrow(
      'Le serveur met trop de temps à répondre. Réessayez dans un instant.'
    );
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
      patch: vi.spyOn(api, 'patch').mockReturnValue(ok),
      del: vi.spyOn(api, 'delete').mockReturnValue(ok),
    };
  }

  it('authService targets the auth endpoints', async () => {
    const { get, post, patch } = stubApi();

    await authService.login('admin@example.com', 'secret');
    await authService.me();
    await authService.updateProfile({ full_name: 'Nouveau Nom' });
    await authService.changePassword({ current_password: 'a', new_password: 'b' });
    await authService.logout();

    expect(post.mock.calls).toEqual([
      ['/auth/login', { email: 'admin@example.com', password: 'secret' }],
      ['/auth/change-password', { current_password: 'a', new_password: 'b' }],
      ['/auth/logout'],
    ]);
    expect(get).toHaveBeenCalledWith('/auth/me');
    expect(patch).toHaveBeenCalledWith('/auth/me', { full_name: 'Nouveau Nom' });
  });

  it('userService targets the accounts endpoints (never sends a password back)', async () => {
    const { get, post, patch } = stubApi();

    await userService.getUsers({ role: 'viewer', page: 2 });
    await userService.createUser({ full_name: 'Test Exemple', email: 'a@example.com', role: 'viewer', temporary_password: 'Temporaire-2026' });
    await userService.updateUser(7, { role: 'operator' });
    await userService.resetUserPassword(7, 'Temporaire-2026');

    expect(get).toHaveBeenCalledWith('/users', { params: { role: 'viewer', page: 2 } });
    expect(post.mock.calls).toEqual([
      ['/users', { full_name: 'Test Exemple', email: 'a@example.com', role: 'viewer', temporary_password: 'Temporaire-2026' }],
      ['/users/7/reset-password', { temporary_password: 'Temporaire-2026' }],
    ]);
    expect(patch).toHaveBeenCalledWith('/users/7', { role: 'operator' });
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

  it('clientService targets the clients endpoints', async () => {
    const { get, post, put, del } = stubApi();

    await clientService.getClients({ page: 2, limit: 20, type: 'client', search: 'PULL' });
    await clientService.getClientById(7);
    await clientService.createClient({ name: 'PULLMAN' });
    await clientService.updateClient(7, { city: 'Douala' });
    await clientService.deleteClient(7);

    expect(get.mock.calls).toEqual([
      ['/clients', { params: { page: 2, limit: 20, type: 'client', search: 'PULL' } }],
      ['/clients/7'],
    ]);
    expect(post).toHaveBeenCalledWith('/clients', { name: 'PULLMAN' });
    expect(put).toHaveBeenCalledWith('/clients/7', { city: 'Douala' });
    expect(del).toHaveBeenCalledWith('/clients/7');
  });

  it('clientService.getClients drops empty filters (no "?type=&search=")', async () => {
    const { get } = stubApi();

    await clientService.getClients({ page: 1, type: '', search: '   ', limit: undefined });
    await clientService.getClients();

    expect(get.mock.calls).toEqual([
      ['/clients', { params: { page: 1 } }],
      ['/clients', { params: {} }],
    ]);
  });

  it('clientService.getClients returns the page and its pagination', async () => {
    const page = { clients: [{ id: 7 }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } };
    vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: page, error: null } });

    await expect(clientService.getClients()).resolves.toEqual(page);
  });

  it('clientService.getClientOptions asks for the largest page and returns the array (dropdowns)', async () => {
    const clients = [{ id: 7, code: 'CLI0007', name: 'PULLMAN' }];
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { clients, pagination: {} } } });

    await expect(clientService.getClientOptions()).resolves.toEqual(clients);
    expect(get).toHaveBeenCalledWith('/clients', { params: { limit: 100 } });
  });

  it('clientService forwards the backend message and status on error', async () => {
    vi.spyOn(api, 'post').mockRejectedValue({
      response: { status: 409, data: { success: false, data: null, error: 'Le nom de client "PULLMAN" est déjà utilisé.' } },
    });

    const error = await clientService.createClient({ name: 'PULLMAN' }).catch((err) => err);

    expect(error.message).toBe('Le nom de client "PULLMAN" est déjà utilisé.');
    expect(error.status).toBe(409);
  });

  it('containerService targets the containers endpoints', async () => {
    const { get, post, put, del } = stubApi();

    await containerService.getContainers({ booking_id: 7 });
    await containerService.getContainerById(5);
    await containerService.getContainerMovements(5);
    await containerService.createContainer({ container_number: 'TEST0000001' });
    await containerService.updateContainer(5, { state: 'VIDE' });
    await containerService.exitContainer(5, { vehicle_id: 7, processed: false });
    await containerService.returnContainer(5);
    await containerService.markContainerTreated(5);
    await containerService.cancelContainerExit(5, 'Sortie par erreur');
    await containerService.cancelContainerProcessing(5, 'Mauvais conteneur');
    await containerService.deleteContainer(5);

    expect(get.mock.calls).toEqual([
      ['/containers', { params: { booking_id: 7 } }],
      ['/containers/5'],
      ['/containers/5/movements'],
    ]);
    expect(post.mock.calls).toEqual([
      ['/containers', { container_number: 'TEST0000001' }],
      ['/containers/5/exit', { vehicle_id: 7, processed: false }],
      ['/containers/5/return', {}],
      ['/containers/5/mark-treated', {}],
      ['/containers/5/cancel-exit', { reason: 'Sortie par erreur' }],
      ['/containers/5/cancel-processing', { reason: 'Mauvais conteneur' }],
    ]);
    expect(put).toHaveBeenCalledWith('/containers/5', { state: 'VIDE' });
    expect(del).toHaveBeenCalledWith('/containers/5');
  });
});

describe('api — langue', () => {
  it('sends the language of the interface with every request, so the server can answer in it', () => {
    expect(runRequestInterceptor({ headers: {} }).headers['Accept-Language']).toBe('fr');
  });

  it('follows a language change', async () => {
    await i18n.changeLanguage('en');

    expect(runRequestInterceptor({ headers: {} }).headers['Accept-Language']).toBe('en');
  });

  it('is sent even before sign-in, when there is no token (login page)', async () => {
    await i18n.changeLanguage('en');
    const config = runRequestInterceptor({ headers: {} });

    expect(config.headers).not.toHaveProperty('Authorization');
    expect(config.headers['Accept-Language']).toBe('en');
  });
});

describe('unwrapResponse — messages sans réponse du serveur, dans la langue en cours', () => {
  const network = () => unwrapResponse(Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }))).catch((err) => err.message);
  const timeout = () => unwrapResponse(Promise.reject(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }))).catch((err) => err.message);

  it('speaks French by default', async () => {
    expect(await network()).toBe('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.');
    expect(await timeout()).toBe('Le serveur met trop de temps à répondre. Réessayez dans un instant.');
    expect(await unwrapResponse(Promise.reject(new Error(''))).catch((err) => err.message)).toBe('Une erreur est survenue.');
  });

  it('speaks English when the interface does', async () => {
    await i18n.changeLanguage('en');

    expect(await network()).toBe('Unable to reach the server. Check your connection, then try again.');
    expect(await timeout()).toBe('The server is taking too long to respond. Try again in a moment.');
    expect(await unwrapResponse(Promise.reject(new Error(''))).catch((err) => err.message)).toBe('Something went wrong.');
  });

  it('keeps the message of the server as it comes (it is already in the language of the account)', async () => {
    await i18n.changeLanguage('en');
    const message = await unwrapResponse(Promise.reject({ response: { status: 409, data: { error: 'This email is already in use.' } } })).catch((err) => err.message);

    expect(message).toBe('This email is already in use.');
  });
});
