import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServerWake, installWakeTracking, SLEEP_AFTER_IDLE_MS, SLOW_REQUEST_MS } from '../serverWake';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-27T08:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('createServerWake', () => {
  it('says the server is waking up when the first request is slow, until it answers', () => {
    const wake = createServerWake();
    const id = wake.start();

    vi.advanceTimersByTime(SLOW_REQUEST_MS - 1);
    expect(wake.isWaking()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(wake.isWaking()).toBe(true);

    wake.finish(id, { reachedServer: true });
    expect(wake.isWaking()).toBe(false);
  });

  it('stays silent when the server answers quickly', () => {
    const wake = createServerWake();
    const id = wake.start();
    vi.advanceTimersByTime(500);
    wake.finish(id, { reachedServer: true });

    vi.advanceTimersByTime(SLOW_REQUEST_MS * 2);
    expect(wake.isWaking()).toBe(false);
  });

  it('does not blame a sleeping server for a slow request while the session is active (export, import)', () => {
    const wake = createServerWake();
    wake.finish(wake.start(), { reachedServer: true });

    vi.advanceTimersByTime(60_000);
    wake.start();
    vi.advanceTimersByTime(SLOW_REQUEST_MS * 5);

    expect(wake.isWaking()).toBe(false);
  });

  it('suspects sleep again after a long idle time (Render sleeps after 15 minutes without traffic)', () => {
    const wake = createServerWake();
    wake.finish(wake.start(), { reachedServer: true });

    vi.advanceTimersByTime(SLEEP_AFTER_IDLE_MS + 1);
    const id = wake.start();
    vi.advanceTimersByTime(SLOW_REQUEST_MS);
    expect(wake.isWaking()).toBe(true);

    wake.finish(id, { reachedServer: true });
    expect(wake.isWaking()).toBe(false);
  });

  it('counts an error answer as a reached server, but not a network failure', () => {
    const wake = createServerWake();
    const failed = wake.start();
    vi.advanceTimersByTime(SLOW_REQUEST_MS);
    wake.finish(failed, { reachedServer: false });
    expect(wake.isWaking()).toBe(false);

    // Toujours aucune réponse reçue : la requête suivante peut encore trouver le serveur endormi.
    const retry = wake.start();
    vi.advanceTimersByTime(SLOW_REQUEST_MS);
    expect(wake.isWaking()).toBe(true);
    wake.finish(retry, { reachedServer: true });
    expect(wake.isWaking()).toBe(false);
  });

  it('once one request reaches the server, the others in flight no longer mean a sleeping server', () => {
    const wake = createServerWake();
    const quick = wake.start();
    wake.start(); // export lent lancé au même moment

    vi.advanceTimersByTime(1000);
    wake.finish(quick, { reachedServer: true });
    vi.advanceTimersByTime(SLOW_REQUEST_MS * 5);

    expect(wake.isWaking()).toBe(false);
  });

  it('notifies subscribers only when the state changes, until they unsubscribe', () => {
    const wake = createServerWake();
    const listener = vi.fn();
    const unsubscribe = wake.subscribe(listener);

    const first = wake.start();
    const second = wake.start();
    vi.advanceTimersByTime(SLOW_REQUEST_MS);
    expect(listener).toHaveBeenCalledTimes(1);

    wake.finish(first, { reachedServer: true });
    wake.finish(second, { reachedServer: true });
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    wake.finish(wake.start(), { reachedServer: true });
    vi.advanceTimersByTime(SLEEP_AFTER_IDLE_MS * 2);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('ignores an unknown or repeated finish', () => {
    const wake = createServerWake();
    const id = wake.start();
    wake.finish(id, { reachedServer: false });

    expect(() => wake.finish(id, { reachedServer: true })).not.toThrow();
    expect(() => wake.finish(undefined, { reachedServer: true })).not.toThrow();
  });
});

describe('installWakeTracking', () => {
  function instanceWith(adapter) {
    const wake = createServerWake();
    const instance = axios.create({ adapter });
    installWakeTracking(instance, wake);
    return { instance, wake };
  }

  it('follows every axios request of the instance', async () => {
    let answer;
    const { instance, wake } = instanceWith((config) => new Promise((resolve) => (answer = () => resolve({ data: 'ok', status: 200, statusText: 'OK', headers: {}, config }))));

    const request = instance.get('/health');
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS);
    expect(wake.isWaking()).toBe(true);

    answer();
    await expect(request).resolves.toMatchObject({ data: 'ok' });
    expect(wake.isWaking()).toBe(false);
  });

  it('treats an error answer (401, 500…) as a server that is awake, and still rejects', async () => {
    const { instance, wake } = instanceWith((config) => {
      const error = new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, { status: 401, data: {}, headers: {}, config });
      return new Promise((_, reject) => setTimeout(() => reject(error), SLOW_REQUEST_MS + 100));
    });

    const request = instance.get('/me');
    const outcome = expect(request).rejects.toMatchObject({ response: { status: 401 } });
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS);
    expect(wake.isWaking()).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    await outcome;
    expect(wake.isWaking()).toBe(false);

    // Serveur joint : une requête lente juste après n'est plus attribuée au réveil.
    instance.get('/me').catch(() => {});
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS);
    expect(wake.isWaking()).toBe(false);
  });
});
