jest.mock('../../../config/env', () => ({ assistantBrainUrl: 'http://brain.test', assistantSecret: 'secret-partage-de-test' }));

const env = require('../../../config/env');
const { step, health, BrainError } = require('../brainClient');

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  global.fetch = jest.fn();
  env.assistantBrainUrl = 'http://brain.test';
  env.assistantSecret = 'secret-partage-de-test';
});

describe('brainClient.step', () => {
  it('posts the tokenized conversation with the shared secret and returns the calls', async () => {
    fetch.mockResolvedValue(reply(200, { calls: [{ name: 'bookings', args: {} }], provider_turn: { role: 'model' } }));
    const out = await step({ lang: 'fr', tools: [], history: [], turn: [{ role: 'user', text: 'Q' }] });
    expect(out).toEqual({ calls: [{ name: 'bookings', args: {} }], provider_turn: { role: 'model' } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://brain.test/chat/step');
    expect(init.method).toBe('POST');
    expect(init.headers['x-assistant-secret']).toBe('secret-partage-de-test');
    expect(JSON.parse(init.body)).toEqual({ lang: 'fr', tools: [], history: [], turn: [{ role: 'user', text: 'Q' }] });
  });

  it.each([
    [429, 'quota'],
    [503, 'indisponible'],
    [500, 'indisponible'],
    [401, 'indisponible'],
  ])('maps HTTP %s to « %s »', async (status, code) => {
    fetch.mockResolvedValue(reply(status, { error: 'x' }));
    await expect(step({ lang: 'fr', tools: [], history: [], turn: [] })).rejects.toMatchObject({ code });
  });

  it('reports a network failure or timeout as unavailable', async () => {
    fetch.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(step({ lang: 'fr', tools: [], history: [], turn: [] })).rejects.toBeInstanceOf(BrainError);
  });

  it('refuses a malformed answer', async () => {
    fetch.mockResolvedValue(reply(200, { calls: 'non' }));
    await expect(step({ lang: 'fr', tools: [], history: [], turn: [] })).rejects.toMatchObject({ code: 'indisponible' });
  });

  it('never calls anything when the service is not configured', async () => {
    env.assistantBrainUrl = '';
    await expect(step({ lang: 'fr', tools: [], history: [], turn: [] })).rejects.toMatchObject({ code: 'non_configure' });
    env.assistantBrainUrl = 'http://brain.test';
    env.assistantSecret = undefined;
    await expect(step({ lang: 'fr', tools: [], history: [], turn: [] })).rejects.toMatchObject({ code: 'non_configure' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('brainClient.health', () => {
  it('returns the service state', async () => {
    fetch.mockResolvedValue(reply(200, { status: 'ok' }));
    await expect(health()).resolves.toBe('ok');
    fetch.mockResolvedValue(reply(200, { status: 'non_configure' }));
    await expect(health()).resolves.toBe('non_configure');
  });

  it('says unavailable rather than failing', async () => {
    fetch.mockRejectedValue(new Error('timeout'));
    await expect(health()).resolves.toBe('indisponible');
    env.assistantBrainUrl = '';
    await expect(health()).resolves.toBe('non_configure');
  });
});
