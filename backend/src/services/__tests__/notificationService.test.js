jest.mock('../../models/driverModel', () => ({ getExpiredPermits: jest.fn(), getExpiringPermits: jest.fn() }));
jest.mock('../../models/bookingModel', () => ({ findLate: jest.fn() }));
jest.mock('../../models/fuelModel', () => ({ detectAnomalies: jest.fn() }));
jest.mock('../../models/auditLogModel', () => ({ findAccountEvents: jest.fn(), findBookingChanges: jest.fn(), findRecordEvents: jest.fn() }));
jest.mock('../../models/importFileModel', () => ({ findSharedWith: jest.fn() }));
jest.mock('../../models/notificationReadModel', () => ({ findReadAt: jest.fn(), markRead: jest.fn(), prune: jest.fn() }));

const driverModel = require('../../models/driverModel');
const bookingModel = require('../../models/bookingModel');
const fuelModel = require('../../models/fuelModel');
const auditLogModel = require('../../models/auditLogModel');
const readModel = require('../../models/notificationReadModel');
const importFileModel = require('../../models/importFileModel');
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
  auditLogModel.findRecordEvents.mockResolvedValue([]);
  importFileModel.findSharedWith.mockResolvedValue([]);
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
        message: 'Le permis P-12 a expiré le 03/10/2026, il y a 12 jours. Ce chauffeur est hors service automatiquement jusqu’au renouvellement du permis.',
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
        title: 'Import délégué',
        message: 'Vous pouvez désormais importer des fichiers (Excel de suivi, PDF de booking), depuis le 13/10/2026 à 09:30.',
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
    expect(notifications[2].title).toBe('Délégation de l’import retirée');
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

describe('enregistrements modifiés, supprimés ou annulés par un autre compte', () => {
  // Entrée du journal telle que la lit findRecordEvents (details : écrits par les contrôleurs).
  const entry = (id, action, resource, resourceId, details, extra = {}) => ({
    id,
    action,
    resource,
    resource_id: String(resourceId),
    details: { created_by: 4, ...details },
    created_at: '2026-10-14T09:30:00.000Z',
    actor_name: 'Paul Superviseur',
    ...extra,
  });
  const containerUpdate = (id, containerId, diff, extra) =>
    entry(id, 'container.update', 'containers', containerId, { label: `MSCU000000${containerId}`, diff }, extra);

  it('asks the journal for what others did on the records the user created, in the last 30 days', async () => {
    await listFor(OPERATOR);

    expect(auditLogModel.findRecordEvents).toHaveBeenCalledWith(4, '2026-09-15');
  });

  it('tells the author of a container what changed, before → after, who and when', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      containerUpdate(91, 5, {
        type: { from: '20FT', to: '40HC' },
        state: { from: 'VIDE', to: 'PLEIN' },
        merchandise: { from: null, to: 'Cacao' },
        consignee_client_id: { from: null, to: 7 },
        arrival_datetime: { from: '2026-10-14T07:00:00.000Z', to: '2026-10-14T08:15:00.000Z' },
      }),
    ]);

    const { notifications } = await listFor(OPERATOR);

    expect(byType(notifications, 'conteneur_modifie')).toEqual([
      expect.objectContaining({
        id: 'conteneur_modifie:5:91',
        category: 'conteneurs',
        severity: 'info',
        title: 'Conteneur MSCU0000005 modifié par Paul Superviseur',
        message:
          'Type : 20FT → 40HC · État : Vide → Plein · Destinataire : changé · Marchandise : non renseignée → Cacao · ' +
          'Arrivée : 14/10/2026 à 08:00 → 14/10/2026 à 09:15. Le 14/10/2026 à 10:30.',
        link: { to: '/containers/5', label: 'Voir le conteneur' },
        date: '2026-10-14T09:30:00.000Z',
      }),
    ]);
  });

  it('merges several changes of the same record (first → last value) and says nothing when they cancel out', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      containerUpdate(91, 5, { type: { from: '20FT', to: '40FT' } }, { created_at: '2026-10-13T08:00:00.000Z' }),
      containerUpdate(95, 5, { type: { from: '40FT', to: '40HC' } }, { actor_name: 'Alice Admin' }),
      containerUpdate(96, 6, { state: { from: 'VIDE', to: 'PLEIN' } }),
      containerUpdate(97, 6, { state: { from: 'PLEIN', to: 'VIDE' } }),
    ]);

    const items = byType((await listFor(OPERATOR)).notifications, 'conteneur_modifie');

    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('conteneur_modifie:5:95');
    expect(items[0].title).toBe('Conteneur MSCU0000005 modifié par Paul Superviseur et Alice Admin');
    expect(items[0].message).toBe('Type : 20FT → 40HC. Dernière modification le 14/10/2026 à 10:30.');
  });

  it('describes each kind of record in its own words, with its link', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      entry(81, 'client.update', 'clients', 12, { label: 'SOCAMAR', diff: { type: { from: 'imp_exp', to: 'hinterland' }, phone: { from: '+237699001122', to: '+237677001122' } } }),
      entry(82, 'vehicle.update', 'vehicles', 7, { label: 'TRSRLT0018', diff: { trailer_plate_number: { from: null, to: 'SRCE0122' }, mileage: { from: '250000', to: '252300' } } }),
      entry(83, 'driver.update', 'drivers', 3, { label: 'Jean Mbarga', diff: { permit_expiry: { from: '2026-12-01', to: '2027-12-01' }, status: { from: 'actif', to: 'inactif' } } }),
      entry(84, 'fuel.update', 'fuel_transactions', 31, {
        label: 'TRSRLT0018',
        transaction_date: '2026-10-12',
        changes: { amount: { from: 99600, to: 98000 }, quantity_liters: { from: 120, to: 118.5 }, vehicle_id: { from: 7, to: 8, from_plate_number: 'TRSRLT0018', to_plate_number: 'CMSRLT0005' } },
      }),
    ]);

    const { notifications } = await listFor(ADMIN);

    expect(byType(notifications, 'client_modifie')[0]).toMatchObject({
      category: 'clients',
      title: 'Client SOCAMAR modifié par Paul Superviseur',
      message: 'Catégorie : IMP/EXP → Hinterland · Téléphone : +237 6 99 00 11 22 → +237 6 77 00 11 22. Le 14/10/2026 à 10:30.',
      link: { to: '/clients/12', label: 'Voir le client' },
    });
    expect(byType(notifications, 'vehicule_modifie')[0]).toMatchObject({
      category: 'vehicules',
      title: 'Véhicule TRSRLT0018 modifié par Paul Superviseur',
      message: 'Semi-remorque : non renseignée → SRCE0122 · Kilométrage : 250\u202f000\u00a0km → 252\u202f300\u00a0km. Le 14/10/2026 à 10:30.',
      link: { to: '/vehicles/7', label: 'Voir le véhicule' },
    });
    expect(byType(notifications, 'chauffeur_modifie')[0]).toMatchObject({
      category: 'chauffeurs',
      title: 'Chauffeur Jean Mbarga modifié par Paul Superviseur',
      message: 'Expiration du permis : 01/12/2026 → 01/12/2027 · Statut : Actif → Inactif. Le 14/10/2026 à 10:30.',
      link: { to: '/drivers/3', label: 'Voir le chauffeur' },
    });
    expect(byType(notifications, 'plein_modifie')[0]).toMatchObject({
      category: 'carburant',
      title: 'Plein du 12/10/2026 (TRSRLT0018) modifié par Paul Superviseur',
      message: 'Véhicule : TRSRLT0018 → CMSRLT0005 · Quantité : 120\u00a0L → 118,5\u00a0L · Montant : 99\u202f600\u00a0FCFA → 98\u202f000\u00a0FCFA. Le 14/10/2026 à 10:30.',
      link: { to: '/fuel/31', label: 'Voir le plein' },
    });
  });

  it('warns the author of a deleted record, pointing to the list (the record is gone)', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      containerUpdate(90, 5, { type: { from: '20FT', to: '40HC' } }),
      entry(91, 'container.delete', 'containers', 5, { label: 'MSCU0000005', container_number: 'MSCU0000005' }),
      entry(92, 'booking.delete', 'bookings', 7, { label: 'BK0007', booking_number: 'BK0007' }),
    ]);

    const { notifications } = await listFor(ADMIN);

    // Supprimé : sa modification n'est plus signalée (le lien mènerait à « introuvable »).
    expect(byType(notifications, 'conteneur_modifie')).toEqual([]);
    expect(byType(notifications, 'conteneur_supprime')).toEqual([
      expect.objectContaining({
        id: 'conteneur_supprime:5:91',
        category: 'conteneurs',
        severity: 'warning',
        title: 'Conteneur MSCU0000005 supprimé par Paul Superviseur',
        message: 'Vous l’aviez enregistré ; il n’apparaît plus dans la liste. Le 14/10/2026 à 10:30.',
        link: { to: '/containers', label: 'Voir les conteneurs' },
      }),
    ]);
    expect(byType(notifications, 'booking_supprime')[0]).toMatchObject({
      category: 'bookings',
      title: 'Booking BK0007 supprimé par Paul Superviseur',
      link: { to: '/bookings', label: 'Voir les bookings' },
    });
  });

  it('warns the author of a container whose processing was cancelled, with the reason', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      entry(93, 'container.unprocess', 'containers', 5, { label: 'MSCU0000005', reason: 'Mauvais conteneur saisi' }),
    ]);

    const [item] = byType((await listFor(OPERATOR)).notifications, 'traitement_annule');

    expect(item).toMatchObject({
      id: 'traitement_annule:5:93',
      category: 'conteneurs',
      severity: 'warning',
      title: 'Traitement annulé : conteneur MSCU0000005',
      message: 'Par Paul Superviseur le 14/10/2026 à 10:30 : « Mauvais conteneur saisi ». Le conteneur est de nouveau à traiter.',
      link: { to: '/containers/5', label: 'Voir le conteneur' },
    });
  });

  it('groups more than three records of the same kind into one notification (no flood)', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([1, 2, 3, 4, 5].map((n) => containerUpdate(90 + n, n, { state: { from: 'VIDE', to: 'PLEIN' } })));

    const [group] = byType((await listFor(OPERATOR)).notifications, 'conteneur_modifie');

    expect(group).toMatchObject({
      category: 'conteneurs',
      title: '5 conteneurs que vous avez enregistrés ont été modifiés',
      message: 'MSCU0000001, MSCU0000002, MSCU0000003 et 2 autres. Par Paul Superviseur.',
      link: { to: '/containers', label: 'Voir les conteneurs' },
      count: 5,
    });
    expect(group.id).toMatch(/^conteneur_modifie:groupe:[0-9a-f]{8}$/);
    expect(group).not.toHaveProperty('members');
  });

  it('shows only what the account may read, and ignores an entry it cannot describe', async () => {
    auditLogModel.findRecordEvents.mockResolvedValue([
      entry(81, 'client.update', 'clients', 12, { label: 'SOCAMAR', diff: { name: { from: 'SOCAMAR', to: 'SOCAMAR SA' } } }),
      entry(82, 'client.update', 'clients', 13, { label: 'X' }),
    ]);

    const fromAdmin = byType((await listFor(ADMIN)).notifications, 'client_modifie');
    const forStranger = await listFor({ id: 4, role: 'inconnu', is_active: true });

    expect(fromAdmin).toHaveLength(1);
    expect(forStranger.notifications).toEqual([]);
  });

  describe('enregistrements sans auteur connu (importés)', () => {
    const shared = (id, action, resource, resourceId, details, extra) => entry(id, action, resource, resourceId, { created_by: null, ...details }, extra);

    it('tells every account that can read the record, in neutral words', async () => {
      auditLogModel.findRecordEvents.mockResolvedValue([
        shared(91, 'container.update', 'containers', 5, { label: 'MSCU0000005', diff: { state: { from: 'VIDE', to: 'PLEIN' } } }),
        shared(92, 'client.delete', 'clients', 12, { label: 'SOCAMAR' }),
      ]);

      const { notifications } = await listFor(VIEWER);

      expect(byType(notifications, 'conteneur_modifie')[0]).toMatchObject({
        title: 'Conteneur MSCU0000005 modifié par Paul Superviseur',
        message: 'État : Vide → Plein. Le 14/10/2026 à 10:30.',
      });
      // Pas « vous l'aviez enregistré » : le lecteur n'en est pas l'auteur.
      expect(byType(notifications, 'client_supprime')[0].message).toBe('Il n’apparaît plus dans la liste. Le 14/10/2026 à 10:30.');
    });

    it('groups them without claiming the reader created them', async () => {
      auditLogModel.findRecordEvents.mockResolvedValue(
        [1, 2, 3, 4].map((n) => shared(90 + n, 'container.update', 'containers', n, { label: `MSCU000000${n}`, diff: { state: { from: 'VIDE', to: 'PLEIN' } } }))
      );

      const [group] = byType((await listFor(OPERATOR)).notifications, 'conteneur_modifie');

      expect(group.title).toBe('4 conteneurs ont été modifiés');
    });

    it('never shows them to an account that cannot read the module', async () => {
      auditLogModel.findRecordEvents.mockResolvedValue([shared(84, 'fuel.delete', 'fuel_transactions', 31, { label: 'TRSRLT0018', transaction_date: '2026-10-12' })]);

      expect(byType((await listFor({ id: 4, role: 'inconnu', is_active: true })).notifications, 'plein_supprime')).toEqual([]);
      expect(byType((await listFor(VIEWER)).notifications, 'plein_supprime')).toHaveLength(1);
    });
  });
});

describe('fichiers d’import partagés', () => {
  const shared = (fileId, extra = {}) => ({ file_id: fileId, file_name: `suivi-${fileId}.xlsx`, kind: 'excel', created_at: '2026-10-14T09:30:00.000Z', shared_by_name: 'Paul Superviseur', ...extra });
  const DELEGATE = user('supervisor', { can_import: true });

  it('tells an account with import access who shared which file with it, and where to find it', async () => {
    importFileModel.findSharedWith.mockResolvedValue([shared(9, { file_name: 'confirmation.pdf', kind: 'pdf' })]);

    const { notifications } = await listFor(DELEGATE);

    expect(importFileModel.findSharedWith).toHaveBeenCalledWith(4, '2026-09-15');
    expect(byType(notifications, 'fichier_partage')).toEqual([
      expect.objectContaining({
        id: 'fichier_partage:9',
        category: 'imports',
        severity: 'info',
        title: 'Fichier partagé avec vous : confirmation.pdf',
        message: 'Paul Superviseur vous l’a partagé le 14/10/2026 à 10:30. Vous pouvez le télécharger ou reprendre son import.',
        link: { to: '/import?partage=moi', label: 'Voir les fichiers partagés' },
      }),
    ]);
  });

  it('groups more than three shared files, and asks nothing to an account without import access', async () => {
    importFileModel.findSharedWith.mockResolvedValue([1, 2, 3, 4].map((id) => shared(id)));

    const [group] = byType((await listFor(DELEGATE)).notifications, 'fichier_partage');
    await listFor(OPERATOR);

    expect(group).toMatchObject({ title: '4 fichiers partagés avec vous', count: 4, link: { to: '/import?partage=moi', label: 'Voir les fichiers partagés' } });
    expect(importFileModel.findSharedWith).toHaveBeenCalledTimes(1);
  });
});
