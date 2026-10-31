// Requêtes des notifications « enregistrement modifié par un autre compte » : SQL compilé par un
// vrai Knex PostgreSQL, sans connexion (les requêtes ne sont jamais exécutées).
jest.mock('../../config/db', () => require('knex')({ client: 'pg' }));

const auditLogModel = require('../auditLogModel');

const sql = (query) => query.toSQL().toNative();

describe('findCreator', () => {
  it('reads the author of the first creation entry of the record', () => {
    const { sql: text, bindings } = sql(auditLogModel.findCreator('clients', 12));

    expect(text).toBe(
      'select "user_id" from "audit_logs" where "resource" = $1 and "resource_id" = $2 and "action" = $3 order by "id" asc limit $4'
    );
    expect(bindings).toEqual(['clients', '12', 'client.create', 1]);
  });

  it('knows the creation action of each tracked resource', () => {
    expect(sql(auditLogModel.findCreator('vehicles', 7)).bindings[2]).toBe('vehicle.create');
    expect(sql(auditLogModel.findCreator('drivers', 3)).bindings[2]).toBe('driver.create');
  });
});

describe('findRecordEvents', () => {
  it('keeps what others did on the records created by the user, since the given day, oldest first', () => {
    const { sql: text, bindings } = sql(auditLogModel.findRecordEvents(4, '2026-09-18'));

    expect(text).toContain('from "audit_logs" as "a" left join "users" as "u" on "u"."id" = "a"."user_id"');
    expect(text).toContain('"a"."action" in (');
    // Ses enregistrements, ou ceux sans auteur connu (importés) : chaque compte qui peut les lire.
    expect(text).toContain("(a.details->>'created_by' = $");
    expect(text).toContain("or jsonb_typeof(a.details->'created_by') = 'null')");
    expect(text).toContain('"a"."user_id" <> $');
    expect(text).toContain("a.created_at >= ($");
    expect(text).toContain('order by "a"."created_at" asc, "a"."id" asc');
    expect(bindings).toEqual(
      expect.arrayContaining(['container.update', 'container.delete', 'container.unprocess', 'client.update', 'driver.delete', 'booking.delete', '4', 4, '2026-09-18'])
    );
  });

  it('never reads the user’s own actions nor the account events', () => {
    const { bindings } = sql(auditLogModel.findRecordEvents(4, '2026-09-18'));

    expect(bindings).not.toContain('user.update');
    expect(bindings).not.toContain('booking.update');
  });
});

describe('findBookingChanges', () => {
  it('reads the changes of the bookings created by the user, or without known author (imported)', () => {
    const { sql: text, bindings } = sql(auditLogModel.findBookingChanges(4, '2026-09-18'));

    expect(text).toContain('("b"."created_by" = $');
    expect(text).toContain('or "b"."created_by" is null)');
    expect(text).toContain('"a"."user_id" <> $');
    expect(bindings).toEqual(expect.arrayContaining(['booking.update', 4, '2026-09-18']));
  });
});
