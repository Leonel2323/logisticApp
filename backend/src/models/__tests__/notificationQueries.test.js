// Requêtes des notifications (étape 1 : alertes calculées à la lecture, sans table dédiée),
// vérifiées sur le SQL PostgreSQL réellement compilé par Knex.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const bookingModel = require('../bookingModel');
const auditLogModel = require('../auditLogModel');

afterEach(() => {
  db.fake.reset();
});

describe('bookingModel.findLate', () => {
  const LATE = /from "bookings" as "b"/;

  it('lists the late bookings (computed status), the most overdue first, with client and remaining containers', async () => {
    db.fake.when(LATE, [{ id: 7, booking_number: 'BK0007', end_date: '2026-09-01', client_name: 'SOCAMAR', remaining: '3' }]);

    const rows = await bookingModel.findLate();

    expect(rows).toEqual([{ id: 7, booking_number: 'BK0007', end_date: '2026-09-01', client_name: 'SOCAMAR', remaining: 3 }]);
    const { sql, bindings } = db.fake.find(LATE)[0];
    expect(sql).toMatch(/"b"\."deleted_at" is null/);
    expect(sql).toMatch(/THEN 'retard'[\s\S]*\) = 'retard'/);
    expect(sql).toMatch(/left join "clients" as "c" on "c"\."id" = "b"\."client_id"/);
    expect(sql).toMatch(/order by "b"\."end_date" asc, "b"\."id" asc limit \$\d+$/);
    expect(bindings.at(-1)).toBe(500);
  });
});

describe('auditLogModel.findAccountEvents', () => {
  const EVENTS = /from "audit_logs" as "a"/;

  it('returns what others did on an account since a date, newest first, with the author name only', async () => {
    db.fake.when(EVENTS, [{ id: 90, action: 'user.password_reset', details: null, created_at: '2026-10-14T09:00:00.000Z', actor_name: 'Administrateur' }]);

    const rows = await auditLogModel.findAccountEvents(4, '2026-09-15');

    expect(rows).toEqual([{ id: 90, action: 'user.password_reset', details: null, created_at: '2026-10-14T09:00:00.000Z', actor_name: 'Administrateur' }]);
    const { sql, bindings } = db.fake.find(EVENTS)[0];
    expect(sql).toMatch(/"a"\."resource" = \$1 and "a"\."resource_id" = \$2/);
    expect(sql).toMatch(/"a"\."action" in \(\$3, \$4\)/);
    // Ses propres actions (changer son mot de passe) ne sont pas des notifications.
    expect(sql).toMatch(/\("a"\."user_id" is null or "a"\."user_id" <> \$5\)/);
    expect(sql).toMatch(/created_at >= \(\$6::date\)::timestamp AT TIME ZONE 'Africa\/Douala'/);
    // Jamais users.* (password_hash) : le nom de l'auteur seulement.
    expect(sql).toMatch(/"u"\."full_name" as "actor_name"/);
    expect(sql).not.toMatch(/"u"\.\*/);
    expect(bindings.slice(0, 6)).toEqual(['users', '4', 'user.password_reset', 'user.update', 4, '2026-09-15']);
  });
});

describe('auditLogModel.findBookingChanges', () => {
  const CHANGES = /from "audit_logs" as "a"/;

  it('returns the changes made by others on the bookings the account created, oldest first', async () => {
    const row = { id: 91, details: { changes: { planned_quantity: 8 }, before: { planned_quantity: 10 } }, created_at: '2026-10-14T09:00:00.000Z', actor_name: 'Superviseur', booking_id: 7, booking_number: 'ZU1400003' };
    db.fake.when(CHANGES, [row]);

    await expect(auditLogModel.findBookingChanges(4, '2026-09-15')).resolves.toEqual([row]);
    const { sql, bindings } = db.fake.find(CHANGES)[0];
    expect(sql).toMatch(/inner join "bookings" as "b" on "a"\."resource_id" = b\.id::text/);
    expect(sql).toMatch(/"a"\."action" = \$1/);
    expect(sql).toMatch(/"b"\."created_by" = \$2/);
    // Ses propres modifications ne lui sont pas notifiées.
    expect(sql).toMatch(/"a"\."user_id" <> \$3/);
    expect(sql).toMatch(/created_at >= \(\$4::date\)::timestamp AT TIME ZONE 'Africa\/Douala'/);
    expect(sql).toMatch(/"u"\."full_name" as "actor_name"/);
    expect(sql).not.toMatch(/"u"\.\*/);
    expect(bindings.slice(0, 4)).toEqual(['booking.update', 4, 4, '2026-09-15']);
  });
});
