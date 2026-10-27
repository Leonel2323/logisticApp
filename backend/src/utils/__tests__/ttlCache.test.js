const { createTtlCache } = require('../ttlCache');

function clock(start = Date.parse('2026-10-19T08:00:00.000Z')) {
  let time = start;
  const now = () => time;
  now.advance = (ms) => {
    time += ms;
  };
  return now;
}

describe('createTtlCache', () => {
  it('computes once, then serves the cached value until the delay has passed', async () => {
    const now = clock();
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10, now });
    const loader = jest.fn(async () => ({ total: 3 }));

    const first = await cache.get('a', loader);
    now.advance(999);
    const second = await cache.get('a', loader);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first).toEqual({ value: { total: 3 }, computedAt: '2026-10-19T08:00:00.000Z' });
  });

  it('computes again once the delay has expired and stamps the new computation time', async () => {
    const now = clock();
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10, now });
    const loader = jest.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new');

    await cache.get('a', loader);
    now.advance(1000);
    const refreshed = await cache.get('a', loader);

    expect(loader).toHaveBeenCalledTimes(2);
    expect(refreshed).toEqual({ value: 'new', computedAt: '2026-10-19T08:00:01.000Z' });
  });

  it('keeps one entry per key', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    const a = await cache.get('a', async () => 1);
    const b = await cache.get('b', async () => 2);
    expect([a.value, b.value]).toEqual([1, 2]);
  });

  it('shares one computation between simultaneous callers', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    let release;
    const loader = jest.fn(() => new Promise((resolve) => (release = resolve)));

    const calls = [cache.get('a', loader), cache.get('a', loader), cache.get('a', loader)];
    release({ total: 9 });
    const results = await Promise.all(calls);

    expect(loader).toHaveBeenCalledTimes(1);
    results.forEach((result) => expect(result.value).toEqual({ total: 9 }));
  });

  it('never caches a failure: the next call tries again', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    const loader = jest.fn().mockRejectedValueOnce(new Error('base indisponible')).mockResolvedValueOnce('ok');

    await expect(cache.get('a', loader)).rejects.toThrow('base indisponible');
    await expect(cache.get('a', loader)).resolves.toMatchObject({ value: 'ok' });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('gives each caller its own copy: changing a result never alters the cache', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    const first = await cache.get('a', async () => ({ list: [1, 2] }));
    first.value.list.push(99);

    const second = await cache.get('a', async () => ({ list: ['autre'] }));
    expect(second.value).toEqual({ list: [1, 2] });
  });

  it('is bounded: the oldest entries are evicted beyond the maximum', async () => {
    const cache = createTtlCache({ ttlMs: 60000, maxEntries: 2 });
    await cache.get('a', async () => 'a');
    await cache.get('b', async () => 'b');
    await cache.get('c', async () => 'c');
    expect(cache.size()).toBe(2);

    const loader = jest.fn(async () => 'a-again');
    await cache.get('a', loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('drops expired entries before evicting live ones', async () => {
    const now = clock();
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 2, now });
    await cache.get('old', async () => 1);
    now.advance(500);
    await cache.get('live', async () => 2);
    now.advance(600);
    await cache.get('new', async () => 3);

    const loader = jest.fn(async () => 'x');
    await cache.get('live', loader);
    expect(loader).not.toHaveBeenCalled();
  });

  it('clear() forgets everything', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    await cache.get('a', async () => 1);
    cache.clear();
    expect(cache.size()).toBe(0);
    const loader = jest.fn(async () => 2);
    await cache.get('a', loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('fresh: true recomputes a live entry and keeps the new value for the next callers', async () => {
    const now = clock();
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10, now });
    const loader = jest.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new');

    await cache.get('a', loader);
    now.advance(10);
    const refreshed = await cache.get('a', loader, { fresh: true });
    const next = await cache.get('a', loader);

    expect(loader).toHaveBeenCalledTimes(2);
    expect(refreshed).toEqual({ value: 'new', computedAt: '2026-10-19T08:00:00.010Z' });
    expect(next).toEqual(refreshed);
  });

  it('fresh: true joins a computation already running instead of starting a second one', async () => {
    const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
    let release;
    const loader = jest.fn(() => new Promise((resolve) => (release = resolve)));

    const first = cache.get('a', loader);
    const second = cache.get('a', loader, { fresh: true });
    release('done');

    expect((await first).value).toBe('done');
    expect((await second).value).toBe('done');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('rejects unusable settings', () => {
    expect(() => createTtlCache({ ttlMs: 0, maxEntries: 10 })).toThrow();
    expect(() => createTtlCache({ ttlMs: 1000, maxEntries: 0 })).toThrow();
  });
});
