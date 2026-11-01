const { rateLimit, MAX_TRACKED } = require('../rateLimit');

function run(limiter, ip = '1.1.1.1', extra = {}) {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    set: (name, value) => {
      headers[name] = value;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  const next = jest.fn();
  limiter({ ip, ...extra }, res, next);
  return { res, headers, next };
}

describe('rateLimit', () => {
  it('counts by the given key (an account), whatever the address, with its own message', () => {
    const limiter = rateLimit({ max: 1, windowMs: 60000, key: (req) => req.body.email, message: 'Trop de tentatives.' });

    expect(run(limiter, '1.1.1.1', { body: { email: 'a@b.cm' } }).next).toHaveBeenCalled();
    const blocked = run(limiter, '2.2.2.2', { body: { email: 'a@b.cm' } });
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.body.error).toBe('Trop de tentatives.');
    expect(run(limiter, '2.2.2.2', { body: { email: 'c@d.cm' } }).next).toHaveBeenCalled();
  });

  it('lets requests through up to the maximum, then answers 429 with a French message', () => {
    const limiter = rateLimit({ max: 3, windowMs: 60000 });

    for (let i = 0; i < 3; i += 1) expect(run(limiter).next).toHaveBeenCalled();
    const blocked = run(limiter);

    expect(blocked.next).not.toHaveBeenCalled();
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.body).toEqual({ success: false, data: null, error: 'Trop de requêtes : patientez un instant, puis réessayez.' });
    expect(blocked.headers['Retry-After']).toBe('60');
  });

  it('counts each address separately', () => {
    const limiter = rateLimit({ max: 1, windowMs: 60000 });
    run(limiter, '1.1.1.1');
    expect(run(limiter, '1.1.1.1').res.statusCode).toBe(429);
    expect(run(limiter, '2.2.2.2').next).toHaveBeenCalled();
  });

  it('opens a new window when the previous one is over', () => {
    let time = 1000;
    const limiter = rateLimit({ max: 1, windowMs: 1000, now: () => time });
    run(limiter);
    expect(run(limiter).res.statusCode).toBe(429);

    time += 1001;

    expect(run(limiter).next).toHaveBeenCalled();
  });

  it('tells the client where it stands', () => {
    const limiter = rateLimit({ max: 5, windowMs: 30000 });
    const { headers } = run(limiter);
    expect(headers).toMatchObject({ 'RateLimit-Limit': '5', 'RateLimit-Remaining': '4', 'RateLimit-Reset': '30' });
  });

  it('keeps its table bounded', () => {
    const limiter = rateLimit({ max: 1, windowMs: 60000 });
    for (let i = 0; i < MAX_TRACKED + 50; i += 1) run(limiter, `ip-${i}`);
    expect(limiter.size()).toBeLessThanOrEqual(MAX_TRACKED);
  });
});
