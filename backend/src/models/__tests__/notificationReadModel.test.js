jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../notificationReadModel');

afterEach(() => {
  db.fake.reset();
});

describe('notificationReadModel', () => {
  it('reads when each of the given notifications was read by the account', async () => {
    db.fake.when(/^select/, [{ notification_id: 'a:1', read_at: '2026-10-15T10:00:00.000Z' }]);

    const map = await model.findReadAt(4, ['a:1', 'b:2']);

    expect(map).toEqual(new Map([['a:1', '2026-10-15T10:00:00.000Z']]));
    const { sql, bindings } = db.fake.queries[0];
    expect(sql).toBe('select "notification_id", "read_at" from "notification_reads" where "user_id" = $1 and "notification_id" in ($2, $3)');
    expect(bindings).toEqual([4, 'a:1', 'b:2']);
  });

  it('does not query for an empty list', async () => {
    expect(await model.findReadAt(4, [])).toEqual(new Map());
    expect(db.fake.queries).toHaveLength(0);
  });

  it('marks as read idempotently (a second read keeps the first time)', async () => {
    await model.markRead(4, ['a:1', 'b:2']);

    const { sql, bindings } = db.fake.queries[0];
    expect(sql).toBe(
      'insert into "notification_reads" ("notification_id", "user_id") values ($1, $2), ($3, $4) on conflict ("user_id", "notification_id") do nothing'
    );
    expect(bindings).toEqual(['a:1', 4, 'b:2', 4]);
  });

  it('forgets only the old reads of notifications that no longer exist (a short absence keeps them)', async () => {
    const before = new Date('2026-07-17T10:00:00.000Z');

    await model.prune(4, ['a:1'], before);
    expect(db.fake.queries[0].sql).toBe('delete from "notification_reads" where "user_id" = $1 and "notification_id" not in ($2) and "read_at" < $3');
    expect(db.fake.queries[0].bindings).toEqual([4, 'a:1', before]);

    await model.prune(4, [], before);
    expect(db.fake.queries[1].sql).toBe('delete from "notification_reads" where "user_id" = $1 and "read_at" < $2');
  });

  it('offers no way back to unread', () => {
    expect(model.markUnread).toBeUndefined();
  });

  it('writes nothing for an empty list', async () => {
    await model.markRead(4, []);
    expect(db.fake.queries).toHaveLength(0);
  });
});
