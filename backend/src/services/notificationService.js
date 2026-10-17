// Notifications : alertes calculées à la lecture à partir des données existantes (rien à
// synchroniser). Chaque source n'est interrogée que pour les rôles qui ont le droit de la voir.
// L'état lu / non lu est gardé en base, par compte (notification_reads) : il suit l'utilisateur
// d'un appareil à l'autre.
const driverModel = require('../models/driverModel');
const bookingModel = require('../models/bookingModel');
const fuelModel = require('../models/fuelModel');
const auditLogModel = require('../models/auditLogModel');
const readModel = require('../models/notificationReadModel');
const { hasPermission } = require('../config/permissions');
const { EXPIRY_WARNING_DAYS, doualaToday, addDays, daysBetween } = require('../constants/drivers');
const { NOTIFICATION_READ_RETENTION_DAYS } = require('../constants/notifications');

// Au-delà de 3 alertes d'un même type : une seule notification, vers la liste filtrée.
const GROUP_ABOVE = 3;
const PREVIEW = 3;
const WINDOW_DAYS = 30;
const FUEL_LIMIT = 100;

const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 };

const ROLE_LABELS = { admin: 'Administrateur', supervisor: 'Superviseur', operator: 'Opérateur', viewer: 'Lecteur' };

// ---------------------------------------------------------------------------
// Formats
// ---------------------------------------------------------------------------

const frDate = (day) => String(day).slice(0, 10).split('-').reverse().join('/');
const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count > 1 ? pluralWord : word}`;
const doualaDateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Douala',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/** « 14/10/2026 à 10:00 » à l'heure de Douala. */
function frDateTime(value) {
  const parts = Object.fromEntries(doualaDateTime.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]));
  return `${parts.day}/${parts.month}/${parts.year} à ${parts.hour}:${parts.minute}`;
}

/** « A, B, C et 41 autres » (ou « A et B »). */
function preview(names, total = names.length) {
  const shown = names.slice(0, PREVIEW);
  const rest = total - shown.length;
  if (rest > 0) return `${shown.join(', ')} et ${plural(rest, 'autre')}`;
  if (shown.length <= 1) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} et ${shown.at(-1)}`;
}

/** Empreinte stable (FNV-1a 32 bits) des membres d'un groupe : un nouveau membre → nouvel id. */
function fingerprint(keys) {
  let hash = 0x811c9dc5;
  for (const char of [...keys].map(String).sort().join('|')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Alertes d'un type : détaillées jusqu'à 3, regroupées au-delà. Un groupe garde (en interne,
 * jamais envoyés à l'écran) les identifiants de ses membres : sa lecture vaut pour chacun d'eux.
 */
function detailedOrGrouped(items, { total = items.length, single, group }) {
  if (total === 0) return [];
  if (total <= GROUP_ABOVE) return items.map(single);
  return [{ ...group(items, total), members: items.map((item) => single(item).id) }];
}

const notification = (base) => ({ count: 1, ...base });

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

function expiredPermits(drivers) {
  const type = 'permis_expire';
  return detailedOrGrouped(drivers, {
    single: (driver) => {
      const days = -driver.permit_days_left;
      return notification({
        id: `${type}:${driver.id}:${driver.permit_expiry}`,
        type,
        category: 'permis',
        severity: 'critical',
        title: `Permis expiré : ${driver.full_name}`,
        message:
          `Le permis${driver.permit_number ? ` ${driver.permit_number}` : ''} a expiré le ${frDate(driver.permit_expiry)}, ` +
          `il y a ${plural(days, 'jour')}. Ce chauffeur ne doit plus conduire tant qu’il n’est pas renouvelé.`,
        link: { to: `/drivers/${driver.id}`, label: 'Voir le chauffeur' },
        date: driver.permit_expiry,
      });
    },
    group: (all, total) => ({
      id: `${type}:groupe:${fingerprint(all.map((d) => `${d.id}:${d.permit_expiry}`))}`,
      type,
      category: 'permis',
      severity: 'critical',
      title: `${total} permis expirés`,
      message: `${preview(all.map((d) => d.full_name), total)}. Ces chauffeurs ne doivent plus conduire tant que leur permis n’est pas renouvelé.`,
      link: { to: '/drivers?permit=expired', label: 'Voir les chauffeurs' },
      date: all[0].permit_expiry,
      count: total,
    }),
  });
}

function whenExpires(days, expiry) {
  if (days === 0) return `aujourd’hui (${frDate(expiry)})`;
  if (days === 1) return `demain (${frDate(expiry)})`;
  return `dans ${plural(days, 'jour')} (${frDate(expiry)})`;
}

function expiringPermits(drivers) {
  const type = 'permis_expire_bientot';
  return detailedOrGrouped(drivers, {
    single: (driver) =>
      notification({
        id: `${type}:${driver.id}:${driver.permit_expiry}`,
        type,
        category: 'permis',
        severity: 'warning',
        title: `Permis bientôt expiré : ${driver.full_name}`,
        message: `Le permis${driver.permit_number ? ` ${driver.permit_number}` : ''} expire ${whenExpires(driver.permit_days_left, driver.permit_expiry)}. Pensez à son renouvellement.`,
        link: { to: `/drivers/${driver.id}`, label: 'Voir le chauffeur' },
        date: driver.permit_expiry,
      }),
    group: (all, total) => ({
      id: `${type}:groupe:${fingerprint(all.map((d) => `${d.id}:${d.permit_expiry}`))}`,
      type,
      category: 'permis',
      severity: 'warning',
      title: `${total} permis expirent dans les ${EXPIRY_WARNING_DAYS} jours`,
      message: `${preview(all.map((d) => d.full_name), total)}. Pensez à leur renouvellement.`,
      link: { to: '/drivers?permit=expiring', label: 'Voir les chauffeurs' },
      date: all[0].permit_expiry,
      count: total,
    }),
  });
}

function lateBookings(bookings, today) {
  const type = 'booking_retard';
  return detailedOrGrouped(bookings, {
    single: (booking) => {
      const days = daysBetween(booking.end_date, today);
      return notification({
        id: `${type}:${booking.id}:${booking.end_date}`,
        type,
        category: 'bookings',
        severity: 'warning',
        title: `Booking ${booking.booking_number} en retard`,
        message:
          `${booking.client_name ?? 'Sans client'} : ${plural(booking.remaining, 'conteneur restant', 'conteneurs restants')}, ` +
          `date de fin dépassée depuis ${plural(days, 'jour')} (${frDate(booking.end_date)}).`,
        link: { to: `/bookings/${booking.id}`, label: 'Voir le booking' },
        date: booking.end_date,
      });
    },
    group: (all, total) => ({
      id: `${type}:groupe:${fingerprint(all.map((b) => `${b.id}:${b.end_date}`))}`,
      type,
      category: 'bookings',
      severity: 'warning',
      title: `${total} bookings en retard`,
      message: 'Des conteneurs restent à traiter après la date de fin.',
      link: { to: '/bookings?status=retard', label: 'Voir les bookings en retard' },
      date: all[0].end_date,
      count: total,
    }),
  });
}

function suspiciousRefuels({ data, pagination }, since) {
  const type = 'carburant_suspect';
  return detailedOrGrouped(data, {
    total: Math.max(Number(pagination?.total ?? 0), data.length),
    single: (refuel) => {
      const [first, ...others] = refuel.anomalies ?? [];
      const more = others.length === 0 ? '' : others.length === 1 ? ' Une autre anomalie sur ce plein.' : ` ${others.length} autres anomalies sur ce plein.`;
      return notification({
        id: `${type}:${refuel.id}`,
        type,
        category: 'carburant',
        severity: 'warning',
        title: `Plein suspect : ${refuel.vehicle?.plate_number ?? 'véhicule inconnu'}`,
        message: `${first?.message ?? 'Consommation ou prix du litre anormal.'}${more}`,
        link: { to: `/fuel/${refuel.id}`, label: 'Voir le plein' },
        date: refuel.transaction_date,
      });
    },
    group: (all, total) => {
      const plates = [...new Set(all.map((refuel) => refuel.vehicle?.plate_number).filter(Boolean))];
      return {
        id: `${type}:groupe:${fingerprint([...all.map((refuel) => refuel.id), `total:${total}`])}`,
        type,
        category: 'carburant',
        severity: 'warning',
        title: `${total} pleins suspects sur les ${WINDOW_DAYS} derniers jours`,
        message: `Véhicules concernés : ${preview(plates)}. Consommation ou prix du litre anormal par rapport aux moyennes.`,
        link: { to: `/fuel?suspectes=1&date_from=${since}`, label: 'Voir les pleins suspects' },
        date: all[0]?.transaction_date ?? since,
        count: total,
      };
    },
  });
}

/** Événements de son propre compte : une notification par changement qui le concerne. */
function accountEvents(events) {
  const result = [];
  const base = (event, key) => ({ id: `compte:${event.id}:${key}`, type: 'compte', category: 'compte', date: event.created_at, count: 1 });
  events.forEach((event) => {
    const when = frDateTime(event.created_at);
    if (event.action === 'user.password_reset') {
      result.push({
        ...base(event, 'mot_de_passe'),
        severity: 'warning',
        title: 'Votre mot de passe a été réinitialisé',
        message: `${event.actor_name ? `Par ${event.actor_name} le` : 'Le'} ${when}. Si vous n’êtes pas à l’origine de cette demande, prévenez un administrateur.`,
        link: { to: '/profil?section=mot-de-passe', label: 'Changer mon mot de passe' },
      });
      return;
    }
    const before = event.details?.before ?? {};
    const after = event.details?.after ?? {};
    const access = { to: '/profil?section=acces', label: 'Voir mes accès' };
    if ('role' in after && after.role !== before.role) {
      const previous = ROLE_LABELS[before.role];
      result.push({
        ...base(event, 'role'),
        severity: 'info',
        title: 'Votre rôle a changé',
        message: `Vous êtes désormais ${ROLE_LABELS[after.role] ?? after.role}${previous ? ` (auparavant ${previous})` : ''}, depuis le ${when}. Vos accès ont été mis à jour.`,
        link: access,
      });
    }
    if ('can_import' in after && after.can_import !== before.can_import) {
      result.push({
        ...base(event, 'import'),
        severity: 'info',
        title: after.can_import ? 'Import Excel délégué' : 'Délégation de l’import Excel retirée',
        message: after.can_import
          ? `Vous pouvez désormais importer des fichiers Excel, depuis le ${when}.`
          : `Vous ne pouvez plus importer de fichiers Excel, depuis le ${when}.`,
        link: access,
      });
    }
  });
  return result;
}

// Champs d'un booking signalés à son auteur quand un autre compte les modifie (ordre du message).
const BOOKING_FIELDS = [
  ['planned_quantity', 'Conteneurs prévus'],
  ['end_date', 'Date de fin'],
  ['start_date', 'Date de début'],
  ['client_id', 'Client'],
  ['shipping_company', 'Compagnie maritime'],
  ['booking_number', 'Numéro'],
];

function bookingValue(field, value) {
  if (value === null || value === undefined || value === '') return field.endsWith('_date') ? 'non renseignée' : 'non renseigné';
  return field.endsWith('_date') ? frDate(value) : String(value);
}

function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}

/**
 * Modifications de ses bookings par d'autres comptes : une notification par booking, qui va de
 * la première valeur d'avant à la dernière valeur (une valeur revenue à son point de départ
 * n'est pas signalée). Une nouvelle modification donne un nouvel identifiant (à nouveau non lue).
 * `entries` : du plus ancien au plus récent.
 */
function bookingChanges(entries) {
  const byBooking = new Map();
  entries.forEach((entry) => {
    const current = byBooking.get(entry.booking_id) ?? { entry, before: {}, after: {}, actors: [], count: 0 };
    const before = entry.details?.before ?? {};
    const changes = entry.details?.changes ?? {};
    BOOKING_FIELDS.forEach(([field]) => {
      if (!(field in changes)) return;
      if (!(field in current.before)) current.before[field] = before[field] ?? null;
      current.after[field] = changes[field] ?? null;
    });
    const actor = entry.actor_name ?? 'un compte supprimé';
    if (!current.actors.includes(actor)) current.actors.push(actor);
    byBooking.set(entry.booking_id, { ...current, entry, count: current.count + 1 });
  });

  const result = [];
  byBooking.forEach(({ entry, before, after, actors, count }, bookingId) => {
    const parts = BOOKING_FIELDS.filter(([field]) => field in after && String(before[field] ?? '') !== String(after[field] ?? '')).map(
      ([field, label]) => (field === 'client_id' ? `${label} : changé` : `${label} : ${bookingValue(field, before[field])} → ${bookingValue(field, after[field])}`)
    );
    if (parts.length === 0) return;
    const when = frDateTime(entry.created_at);
    result.push(
      notification({
        id: `booking_modifie:${bookingId}:${entry.id}`,
        type: 'booking_modifie',
        category: 'bookings',
        severity: 'info',
        title: `Booking ${entry.booking_number} modifié par ${joinNames(actors)}`,
        message: `${parts.join(' · ')}. ${count > 1 ? `Dernière modification le ${when}` : `Le ${when}`}.`,
        link: { to: `/bookings/${bookingId}`, label: 'Voir le booking' },
        date: entry.created_at,
      })
    );
  });
  // Les plus récentes d'abord.
  return result.reverse();
}

// ---------------------------------------------------------------------------
// Assemblage
// ---------------------------------------------------------------------------

/**
 * Notifications calculées pour l'utilisateur, triées : critiques, puis à surveiller, puis
 * informations (ordre des sources conservé à niveau égal). Une source en échec n'empêche pas
 * les autres : `incomplete` le signale.
 */
async function computeFor(user) {
  const today = doualaToday();
  const since = addDays(today, -WINDOW_DAYS);
  const can = (permission) => hasPermission(user, permission);

  const sources = [];
  if (can('drivers:update')) {
    sources.push(() => driverModel.getExpiredPermits().then(expiredPermits));
    sources.push(() => driverModel.getExpiringPermits(EXPIRY_WARNING_DAYS).then(expiringPermits));
  }
  if (can('bookings:read')) {
    sources.push(() => bookingModel.findLate().then((rows) => lateBookings(rows, today)));
    sources.push(() => auditLogModel.findBookingChanges(user.id, since).then(bookingChanges));
  }
  if (can('fuel:anomalies')) {
    sources.push(() => fuelModel.detectAnomalies(null, { date_from: since, page: 1, limit: FUEL_LIMIT }).then((page) => suspiciousRefuels(page, since)));
  }
  sources.push(() => auditLogModel.findAccountEvents(user.id, since).then(accountEvents));

  const results = await Promise.allSettled(sources.map((source) => source()));
  let incomplete = false;
  const notifications = [];
  results.forEach((result) => {
    if (result.status === 'fulfilled') notifications.push(...result.value);
    else {
      incomplete = true;
      console.error('[notifications] source indisponible :', result.reason);
    }
  });

  // Tri stable : à gravité égale, l'ordre des sources (permis, bookings, carburant, compte).
  notifications.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  return { notifications, incomplete };
}

/** Identifiants dont dépend l'état lu d'une notification : le sien, et ceux de ses membres. */
const readKeys = (item) => [item.id, ...(item.members ?? [])];
const allReadKeys = (notifications) => [...new Set(notifications.flatMap(readKeys))];

/**
 * Lue, et depuis quand : lue elle-même, ou groupe dont chaque membre est lu (lu à la lecture du
 * dernier). Une lecture n'est donc jamais perdue quand un groupe perd un membre ou se défait ;
 * seul un nouveau membre rend le groupe à nouveau non lu.
 */
function readTime(item, readAt) {
  if (readAt.has(item.id)) return readAt.get(item.id);
  const members = item.members ?? [];
  if (members.length === 0 || !members.every((id) => readAt.has(id))) return null;
  return members.map((id) => readAt.get(id)).reduce((latest, at) => (new Date(at) > new Date(latest) ? at : latest));
}

/**
 * Ajoute l'état de lecture du compte (étape 2 : en base, le même sur tous ses appareils).
 * Lecture impossible : tout reste non lu et la liste est signalée incomplète, rien ne se perd.
 */
async function withReadState(user, { notifications, incomplete }) {
  let readAt = new Map();
  let readStateFailed = false;
  try {
    readAt = await readModel.findReadAt(user.id, allReadKeys(notifications));
  } catch (err) {
    readStateFailed = true;
    console.error('[notifications] état de lecture indisponible :', err);
  }
  const items = notifications.map((notification) => {
    const at = readTime(notification, readAt);
    const { members, ...item } = notification;
    return { ...item, read: at !== null, read_at: at };
  });
  return {
    notifications: items,
    unread_count: items.filter((item) => !item.read).length,
    incomplete: incomplete || readStateFailed,
    generated_at: new Date().toISOString(),
  };
}

/**
 * Notifications de l'utilisateur avec leur état de lecture.
 * @returns {Promise<{ notifications: object[], unread_count: number, incomplete: boolean, generated_at: string }>}
 */
async function listFor(user) {
  const computed = await computeFor(user);
  // Seules sont oubliées les lectures de notifications absentes et lues il y a plus de 90 jours :
  // une notification qui revient entre-temps reste lue. Liste incomplète (une source en panne) :
  // on ne touche à rien.
  if (!computed.incomplete) {
    try {
      const before = new Date(Date.now() - NOTIFICATION_READ_RETENTION_DAYS * 24 * 60 * 60 * 1000);
      await readModel.prune(user.id, allReadKeys(computed.notifications), before);
    } catch (err) {
      console.error('[notifications] nettoyage des lectures impossible :', err);
    }
  }
  return withReadState(user, computed);
}

/**
 * Marque comme lues les notifications données, parmi celles que l'utilisateur voit en ce
 * moment (un identifiant inconnu ou d'un autre rôle est ignoré : rien d'arbitraire en base).
 * Une lecture est définitive : il n'existe pas de retour à « non lue ».
 * Une erreur d'écriture remonte : l'écran annule alors son changement.
 * @returns le nouvel état, comme listFor.
 */
async function markRead(user, ids) {
  const computed = await computeFor(user);
  const wanted = new Set(ids);
  await readModel.markRead(user.id, allReadKeys(computed.notifications.filter((item) => wanted.has(item.id))));
  return withReadState(user, computed);
}

async function markAllRead(user) {
  const computed = await computeFor(user);
  await readModel.markRead(user.id, allReadKeys(computed.notifications));
  return withReadState(user, computed);
}

module.exports = { listFor, markRead, markAllRead };
