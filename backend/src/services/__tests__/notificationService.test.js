jest.mock('../../models/driverModel', () => ({ getExpiredPermits: jest.fn(), getExpiringPermits: jest.fn() }));
jest.mock('../../models/bookingModel', () => ({ findLate: jest.fn() }));
jest.mock('../../models/fuelModel', () => ({ detectAnomalies: jest.fn() }));
jest.mock('../../models/auditLogModel', () => ({ findAccountEvents: jest.fn(), findBookingChanges: jest.fn() }));
jest.mock('../../models/notificationReadModel', () => ({ findReadAt: jest.fn(), markRead: jest.fn(), prune: jest.fn() }));

const driverModel = require('../../models/driverModel');
const bookingModel = require('../../models/bookingModel');
const fuelModel = require('../../models/fuelModel');
const auditLogModel = require('../../models/auditLogModel');
const readModel = require('../../models/notificationReadModel');
const notificationService = require('../notificationService');

const { listFor, markRead, markAllRead } = notificationService;

const user = (role, extra = {}) => ({ id: 4, role, is_active: true, can_import: false, ...extra });
const ADMIN = user('admin');
const OPERATOR = user('operator');
const VIEWER = user('viewer');

const driver = (id, expiry, daysLeft, extra = {}) => ({
  id,
  full_name: `Chauffeur ${id}`,
  permit_number: `P-${id}`,
  permit_expiry: expiry,
  permit_days_left: daysLeft,
  ...extra,
});
const booking = (id, endDate, extra = {}) => ({ id, booking_number: `BK${String(id).padStart(4, '0')}`, end_date: endDate, client_name: 'SOCAMAR', remaining: 2, ...extra });
const refuel = (id, extra = {}) => ({
  id,
  transaction_date: '2026-10-10',
  vehicle: { id: 22, plate_number: 'CMSRSW0002' },
  anomalies: [{ code: 'consommation_elevee', message: 'Consommation de 65 L/100 km : 2,18 fois la moyenne de ce véhicule (29,88 L/100 km).' }],
  ...extra,
});

const byType = (notifications, type) => notifications.filter((n) => n.type === type);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-10-15T10:00:00Z') });
  driverModel.getExpiredPermits.mockResolvedValue([]);
  driverModel.getExpiringPermits.mockResolvedValue([]);
  bookingModel.findLate.mockResolvedValue([]);
  fuelModel.detectAnomalies.mockResolvedValue({ data: [], pagination: { total: 0 } });
  auditLogModel.findAccountEvents.mockResolvedValue([]);
  auditLogModel.findBookingChanges.mockResolvedValue([]);
  readModel.findReadAt.mockResolvedValue(new Map());
  readModel.markRead.mockResolvedValue();
  readModel.prune.mockResolvedValue();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  console.error.mockRestore();
});

describe('sources selon les droits', () => {
  it('asks each source only for the roles allowed to see it', async () => {
    await listFor(OPERATOR);

    expect(driverModel.getExpiredPermits).not.toHaveBeenCalled();
    expect(fuelModel.detectAnomalies).not.toHaveBeenCalled();
    expect(bookingModel.findLate).toHaveBeenCalled();
    expect(auditLogModel.findAccountEvents).toHaveBeenCalledWith(4, '2026-09-15');
  });

  it('gives a manager the permits and the suspicious refuels of the last 30 days', async () => {
    await listFor(ADMIN);

    expect(driverModel.getExpiredPermits).toHaveBeenCalled();
    expect(driverModel.getExpiringPermits).toHaveBeenCalledWith(30);
    expect(fuelModel.detectAnomalies).toHaveBeenCalledWith(null, { date_from: '2026-09-15', page: 1, limit: 100 });
  });

  it('returns an empty, complete list when everything is in order', async () => {
    expect(await listFor(VIEWER)).toEqual({ notifications: [], unread_count: 0, incomplete: false, generated_at: '2026-10-15T10:00:00.000Z' });
  });
});

describe('permis', () => {
  it('describes each expired or expiring permit, with a link to the driver', async () => {
    driverModel.getExpiredPermits.mockResolvedValue([driver(12, '2026-10-03', -12)]);
    driverModel.getExpiringPermits.mockResolvedValue([driver(13, '2026-10-16', 1), driver(14, '2026-10-15', 0)]);

    const { notifications } = await listFor(ADMIN);

    expect(byType(notifications, 'permis_expire')).toEqual([
      {
        id: 'permis_expire:12:2026-10-03',
        type: 'permis_expire',
        category: 'permis',
        severity: 'critical',
        title: 'Permis expiré : Chauffeur 12',
        message: 'Le permis P-12 a expiré le 03/10/2026, il y a 12 jours. Ce chauffeur ne doit plus conduire tant qu’il n’est pas renouvelé.',
        link: { to: '/drivers/12', label: 'Voir le chauffeur' },
        date: '2026-10-03',
        count: 1,
        read: false,
        read_at: null,
      },
    ]);
    const soon = byType(notifications, 'permis_expire_bientot');
    expect(soon.map((n) => n.message)).toEqual([
      'Le permis P-13 expire demain (16/10/2026). Pensez à son renouvellement.',
      'Le permis P-14 expire aujourd’hui (15/10/2026). Pensez à son renouvellement.',
    ]);
    expect(soon[0]).toMatchObject({ severity: 'warning', link: { to: '/drivers/13', label: 'Voir le chauffeur' } });
  });

  it('groups more than three permits into one notification pointing to the filtered list', async () => {
    driverModel.getExpiredPermits.mockResolvedValue([1, 2, 3, 4, 5].map((id) => driver(id, '2026-10-01', -14)));

    const [group] = byType((await listFor(ADMIN)).notifications, 'permis_expire');

    expect(group).toMatchObject({
      type: 'permis_expire',
      severity: 'critical',
      title: '5 permis expirés',
      message: 'Chauffeur 1, Chauffeur 2, Chauffeur 3 et 2 autres. Ces chauffeurs ne doivent plus conduire tant que leur permis n’est pas renouvelé.',
      link: { to: '/drivers?permit=expired', label: 'Voir les chauffeurs' },
      count: 5,
    });
    expect(group.id).toMatch(/^permis_expire:groupe:[0-9a-f]{8}$/);
  });

  it('gives a group a new id when its members change', async () => {
    driverModel.getExpiredPermits.mockResolvedValue([1, 2, 3, 4].map((id) => driver(id, '2026-10-01', -14)));
    const [before] = (await listFor(ADMIN)).notifications;
    driverModel.getExpiredPermits.mockResolvedValue([1, 2, 3, 4, 5].map((id) => driver(id, '2026-10-01', -14)));
    const [after] = (await listFor(ADMIN)).notifications;
    driverModel.getExpiredPermits.mockResolvedValue([4, 3, 2, 1].map((id) => driver(id, '2026-10-01', -14)));
    const [reordered] = (await listFor(ADMIN)).notifications;

    expect(after.id).not.toBe(before.id);
    expect(reordered.id).toBe(before.id);
  });
});

describe('bookings en retard', () => {
  it('describes a late booking: client, remaining containers, days late', async () => {
    bookingModel.findLate.mockResolvedValue([booking(7, '2026-10-05', { remaining: 1 })]);

    const [notification] = (await listFor(VIEWER)).notifications;

    expect(notification).toEqual({
      id: 'booking_retard:7:2026-10-05',
      type: 'booking_retard',
      category: 'bookings',
      severity: 'warning',
      title: 'Booking BK0007 en retard',
      message: 'SOCAMAR : 1 conteneur restant, date de fin dépassée depuis 10 jours (05/10/2026).',
      link: { to: '/bookings/7', label: 'Voir le booking' },
      date: '2026-10-05',
      count: 1,
      read: false,
      read_at: null,
    });
  });

  it('groups 44 late bookings, the most overdue first', async () => {
    bookingModel.findLate.mockResolvedValue(Array.from({ length: 44 }, (_, index) => booking(index + 1, '2026-09-01')));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group).toMatchObject({
      title: '44 bookings en retard',
      message: 'Des conteneurs restent à traiter après la date de fin.',
      link: { to: '/bookings?status=retard', label: 'Voir les bookings en retard' },
      count: 44,
      date: '2026-09-01',
    });
  });
});

describe('carburant (fraude : responsables seulement)', () => {
  it('describes a suspicious refuel with its first anomaly', async () => {
    fuelModel.detectAnomalies.mockResolvedValue({
      data: [refuel(31, { anomalies: [...refuel(31).anomalies, { code: 'prix_litre_eleve', message: 'Prix…' }] })],
      pagination: { total: 1 },
    });

    const [notification] = (await listFor(ADMIN)).notifications;

    expect(notification).toEqual({
      id: 'carburant_suspect:31',
      type: 'carburant_suspect',
      category: 'carburant',
      severity: 'warning',
      title: 'Plein suspect : CMSRSW0002',
      message: 'Consommation de 65 L/100 km : 2,18 fois la moyenne de ce véhicule (29,88 L/100 km). Une autre anomalie sur ce plein.',
      link: { to: '/fuel/31', label: 'Voir le plein' },
      date: '2026-10-10',
      count: 1,
      read: false,
      read_at: null,
    });
  });

  it('groups the suspicious refuels of the period, counting all of them', async () => {
    fuelModel.detectAnomalies.mockResolvedValue({ data: [31, 30, 29, 28].map((id) => refuel(id)), pagination: { total: 120 } });

    const [group] = (await listFor(ADMIN)).notifications;

    expect(group).toMatchObject({
      title: '120 pleins suspects sur les 30 derniers jours',
      message: 'Véhicules concernés : CMSRSW0002. Consommation ou prix du litre anormal par rapport aux moyennes.',
      link: { to: '/fuel?suspectes=1&date_from=2026-09-15', label: 'Voir les pleins suspects' },
      count: 120,
    });
  });
});

describe('compte', () => {
  it('warns about a password reset done by an administrator', async () => {
    auditLogModel.findAccountEvents.mockResolvedValue([
      { id: 90, action: 'user.password_reset', details: null, created_at: '2026-10-14T09:00:00.000Z', actor_name: 'Administrateur' },
    ]);

    const [notification] = (await listFor(VIEWER)).notifications;

    expect(notification).toEqual({
      id: 'compte:90:mot_de_passe',
      type: 'compte',
      category: 'compte',
      severity: 'warning',
      title: 'Votre mot de passe a été réinitialisé',
      message: 'Par Administrateur le 14/10/2026 à 10:00. Si vous n’êtes pas à l’origine de cette demande, prévenez un administrateur.',
      link: { to: '/profil?section=mot-de-passe', label: 'Changer mon mot de passe' },
      date: '2026-10-14T09:00:00.000Z',
      count: 1,
      read: false,
      read_at: null,
    });
  });

  it('explains each change of role or delegation, one notification per change', async () => {
    auditLogModel.findAccountEvents.mockResolvedValue([
      {
        id: 91,
        action: 'user.update',
        details: { before: { role: 'operator', can_import: false }, after: { role: 'supervisor', can_import: true } },
        created_at: '2026-10-13T08:30:00.000Z',
        actor_name: null,
      },
      { id: 92, action: 'user.update', details: { before: { full_name: 'A' }, after: { full_name: 'B' } }, created_at: '2026-10-12T08:00:00.000Z', actor_name: 'X' },
    ]);

    const { notifications } = await listFor(VIEWER);

    expect(notifications.map(({ id, title, message, link }) => ({ id, title, message, link }))).toEqual([
      {
        id: 'compte:91:role',
        title: 'Votre rôle a changé',
        message: 'Vous êtes désormais Superviseur (auparavant Opérateur), depuis le 13/10/2026 à 09:30. Vos accès ont été mis à jour.',
        link: { to: '/profil?section=acces', label: 'Voir mes accès' },
      },
      {
        id: 'compte:91:import',
        title: 'Import Excel délégué',
        message: 'Vous pouvez désormais importer des fichiers Excel, depuis le 13/10/2026 à 09:30.',
        link: { to: '/profil?section=acces', label: 'Voir mes accès' },
      },
    ]);
  });
});

describe('ordre et robustesse', () => {
  it('lists the critical first, then what needs attention, then information', async () => {
    auditLogModel.findAccountEvents.mockResolvedValue([
      { id: 91, action: 'user.update', details: { before: { can_import: true }, after: { can_import: false } }, created_at: '2026-10-13T08:30:00.000Z', actor_name: 'X' },
    ]);
    bookingModel.findLate.mockResolvedValue([booking(7, '2026-10-05')]);
    driverModel.getExpiredPermits.mockResolvedValue([driver(12, '2026-10-03', -12)]);

    const { notifications } = await listFor(user('supervisor'));

    expect(notifications.map((n) => [n.severity, n.type])).toEqual([
      ['critical', 'permis_expire'],
      ['warning', 'booking_retard'],
      ['info', 'compte'],
    ]);
    expect(notifications[2].title).toBe('Délégation de l’import Excel retirée');
  });

  it('still answers when a source fails, and says the list is incomplete', async () => {
    bookingModel.findLate.mockRejectedValue(new Error('connexion perdue'));
    driverModel.getExpiredPermits.mockResolvedValue([driver(12, '2026-10-03', -12)]);

    const result = await listFor(ADMIN);

    expect(result.incomplete).toBe(true);
    expect(result.notifications.map((n) => n.type)).toEqual(['permis_expire']);
    expect(console.error).toHaveBeenCalled();
  });
});

describe('étape 2 : état lu en base', () => {
  const LATE = [booking(7, '2026-10-05'), booking(8, '2026-10-06')];

  it('says which notifications this account has read, and when, with the unread count', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);
    readModel.findReadAt.mockResolvedValue(new Map([['booking_retard:7:2026-10-05', '2026-10-15T09:00:00.000Z']]));

    const result = await listFor(VIEWER);

    expect(readModel.findReadAt).toHaveBeenCalledWith(4, ['booking_retard:7:2026-10-05', 'booking_retard:8:2026-10-06']);
    expect(result.notifications.map(({ id, read, read_at: readAt }) => [id, read, readAt])).toEqual([
      ['booking_retard:7:2026-10-05', true, '2026-10-15T09:00:00.000Z'],
      ['booking_retard:8:2026-10-06', false, null],
    ]);
    expect(result.unread_count).toBe(1);
  });

  it('forgets only the reads of notifications gone for 90 days, never on an incomplete list', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);
    await listFor(VIEWER);
    expect(readModel.prune).toHaveBeenCalledWith(4, ['booking_retard:7:2026-10-05', 'booking_retard:8:2026-10-06'], new Date('2026-07-17T10:00:00.000Z'));

    readModel.prune.mockClear();
    auditLogModel.findAccountEvents.mockRejectedValue(new Error('panne'));
    await listFor(VIEWER);
    expect(readModel.prune).not.toHaveBeenCalled();
  });

  it('still lists the notifications when the read state cannot be loaded (all unread, incomplete)', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);
    readModel.findReadAt.mockRejectedValue(new Error('panne'));

    const result = await listFor(VIEWER);

    expect(result.notifications).toHaveLength(2);
    expect(result.notifications.every((n) => n.read === false)).toBe(true);
    expect(result.incomplete).toBe(true);
  });

  it('marks as read only the notifications this account can currently see, then answers the new state', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);
    readModel.findReadAt.mockResolvedValue(new Map([['booking_retard:7:2026-10-05', '2026-10-15T10:00:00.000Z']]));

    const result = await markRead(VIEWER, ['booking_retard:7:2026-10-05', 'permis_expire:99:2026-01-01', 'inventee:1']);

    expect(readModel.markRead).toHaveBeenCalledWith(4, ['booking_retard:7:2026-10-05']);
    expect(result.unread_count).toBe(1);
  });

  it('marks everything currently shown as read', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);

    await markAllRead(VIEWER);

    expect(readModel.markRead).toHaveBeenCalledWith(4, ['booking_retard:7:2026-10-05', 'booking_retard:8:2026-10-06']);
  });

  it('offers no way back to unread: a read notification stays read', () => {
    expect(notificationService.markUnread).toBeUndefined();
  });

  it('lets a write failure surface (the screen undoes its optimistic change)', async () => {
    bookingModel.findLate.mockResolvedValue(LATE);
    readModel.markRead.mockRejectedValue(new Error('connexion perdue'));

    await expect(markAllRead(VIEWER)).rejects.toThrow('connexion perdue');
  });
});

describe('groupes : une lecture n’est jamais perdue', () => {
  const late = (ids) => ids.map((id) => booking(id, `2026-10-0${id}`));
  const member = (id) => `booking_retard:${id}:2026-10-0${id}`;
  const readAll = (ids, at = '2026-10-15T09:00:00.000Z') => new Map(ids.map((id) => [member(id), at]));

  it('never sends the internal list of members to the screen', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group).not.toHaveProperty('members');
  });

  it('reads the state of the group and of each of its members', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(readModel.findReadAt).toHaveBeenCalledWith(4, [group.id, member(1), member(2), member(3), member(4)]);
    expect(readModel.prune).toHaveBeenCalledWith(4, [group.id, member(1), member(2), member(3), member(4)], expect.any(Date));
  });

  it('marks the group and each of its members as read', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));
    const [group] = (await listFor(VIEWER)).notifications;

    await markRead(VIEWER, [group.id]);

    expect(readModel.markRead).toHaveBeenCalledWith(4, [group.id, member(1), member(2), member(3), member(4)]);
  });

  it('keeps a group read when one of its members leaves it (its id changes)', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));
    readModel.findReadAt.mockResolvedValue(readAll([1, 2, 3, 4, 5]));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group).toMatchObject({ read: true, read_at: '2026-10-15T09:00:00.000Z' });
  });

  it('keeps each notification read when a read group splits up', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3]));
    readModel.findReadAt.mockResolvedValue(readAll([1, 2, 3, 4]));

    const result = await listFor(VIEWER);

    expect(result.notifications.map((n) => n.read)).toEqual([true, true, true]);
    expect(result.unread_count).toBe(0);
  });

  it('shows a group unread again only when a new member joins it', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4, 5]));
    readModel.findReadAt.mockResolvedValue(readAll([1, 2, 3, 4]));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group).toMatchObject({ read: false, read_at: null });
  });

  it('dates a group read when its last member was read', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));
    readModel.findReadAt.mockResolvedValue(
      new Map([...readAll([1, 2, 3]), [member(4), '2026-10-15T09:30:00.000Z']])
    );

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group.read_at).toBe('2026-10-15T09:30:00.000Z');
  });

  it('still honours a group read before members were recorded (its own id)', async () => {
    bookingModel.findLate.mockResolvedValue(late([1, 2, 3, 4]));
    const [unread] = (await listFor(VIEWER)).notifications;
    readModel.findReadAt.mockResolvedValue(new Map([[unread.id, '2026-10-14T08:00:00.000Z']]));

    const [group] = (await listFor(VIEWER)).notifications;

    expect(group).toMatchObject({ read: true, read_at: '2026-10-14T08:00:00.000Z' });
  });
});

describe('bookings modifiés par un autre compte', () => {
  const change = (id, bookingId, before, changes, extra = {}) => ({
    id,
    booking_id: bookingId,
    booking_number: `BK${String(bookingId).padStart(4, '0')}`,
    details: { before, changes },
    created_at: '2026-10-14T09:30:00.000Z',
    actor_name: 'Paul Superviseur',
    ...extra,
  });

  it('tells the author what changed, the old and new values, who and when', async () => {
    auditLogModel.findBookingChanges.mockResolvedValue([
      change(91, 7, { planned_quantity: 10, end_date: '2026-10-20' }, { planned_quantity: 8, end_date: '2026-10-25' }),
    ]);

    const { notifications } = await listFor(OPERATOR);

    expect(auditLogModel.findBookingChanges).toHaveBeenCalledWith(4, '2026-09-15');
    expect(byType(notifications, 'booking_modifie')).toEqual([
      expect.objectContaining({
        id: 'booking_modifie:7:91',
        category: 'bookings',
        severity: 'info',
        title: 'Booking BK0007 modifié par Paul Superviseur',
        message: 'Conteneurs prévus : 10 → 8 · Date de fin : 20/10/2026 → 25/10/2026. Le 14/10/2026 à 10:30.',
        link: { to: '/bookings/7', label: 'Voir le booking' },
        date: '2026-10-14T09:30:00.000Z',
      }),
    ]);
  });

  it('merges several changes of the same booking into one notification (first → last value)', async () => {
    auditLogModel.findBookingChanges.mockResolvedValue([
      change(91, 7, { planned_quantity: 10 }, { planned_quantity: 8 }, { created_at: '2026-10-13T08:00:00.000Z' }),
      change(95, 7, { planned_quantity: 8 }, { planned_quantity: 6 }, { actor_name: 'Alice Admin' }),
    ]);

    const [item] = byType((await listFor(OPERATOR)).notifications, 'booking_modifie');

    expect(item.id).toBe('booking_modifie:7:95');
    expect(item.title).toBe('Booking BK0007 modifié par Paul Superviseur et Alice Admin');
    expect(item.message).toBe('Conteneurs prévus : 10 → 6. Dernière modification le 14/10/2026 à 10:30.');
  });

  it('says nothing when the values came back to where they were', async () => {
    auditLogModel.findBookingChanges.mockResolvedValue([
      change(91, 7, { planned_quantity: 10 }, { planned_quantity: 8 }),
      change(92, 7, { planned_quantity: 8 }, { planned_quantity: 10 }),
    ]);

    expect(byType((await listFor(OPERATOR)).notifications, 'booking_modifie')).toEqual([]);
  });

  it('names a client change without exposing identifiers, and an empty value in words', async () => {
    auditLogModel.findBookingChanges.mockResolvedValue([change(91, 7, { client_id: 5, end_date: null }, { client_id: 9, end_date: '2026-10-25' })]);

    const [item] = byType((await listFor(OPERATOR)).notifications, 'booking_modifie');

    expect(item.message).toBe('Date de fin : non renseignée → 25/10/2026 · Client : changé. Le 14/10/2026 à 10:30.');
  });

  it('is not asked for an account that cannot read the bookings', async () => {
    await listFor({ id: 4, role: 'inconnu', is_active: true });
    expect(auditLogModel.findBookingChanges).not.toHaveBeenCalled();
  });
});
