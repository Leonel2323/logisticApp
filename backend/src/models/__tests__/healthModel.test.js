jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const { pingDatabase, PING_TIMEOUT_MS } = require('../healthModel');

describe('pingDatabase', () => {
  it('runs a trivial query with a short timeout', async () => {
    db.fake.when(/select 1/, [{ ok: 1 }]);
    await expect(pingDatabase()).resolves.toBe(true);
    expect(db.fake.sql()).toEqual([expect.stringMatching(/^select 1/)]);
    expect(PING_TIMEOUT_MS).toBe(3000);
  });
});
