// Notifications : alertes calculées à la lecture à partir des données existantes (rien à
// synchroniser). Chaque source n'est interrogée que pour les rôles qui ont le droit de la voir.
// L'état lu / non lu est gardé en base, par compte (notification_reads) : il suit l'utilisateur
// d'un appareil à l'autre.
const driverModel = require('../models/driverModel');
const bookingModel = require('../models/bookingModel');
const fuelModel = require('../models/fuelModel');
const auditLogModel = require('../models/auditLogModel');
const readModel = require('../models/notificationReadModel');
const importFileModel = require('../models/importFileModel');
const { hasPermission } = require('../config/permissions');
const { formatPhone } = require('../utils/phone');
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
          `il y a ${plural(days, 'jour')}. Ce chauffeur est hors service automatiquement jusqu’au renouvellement du permis.`,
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
        title: after.can_import ? 'Import délégué' : 'Délégation de l’import retirée',
        message: after.can_import
          ? `Vous pouvez désormais importer des fichiers (Excel de suivi, PDF de booking), depuis le ${when}.`
          : `Vous ne pouvez plus importer de fichiers, depuis le ${when}.`,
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
// Enregistrements modifiés, supprimés ou annulés par un autre compte
// ---------------------------------------------------------------------------

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const withUnit = (value, unit) => `${NUMBER.format(Number(value))}\u00a0${unit}`;

const ENUMS = {
  containerState: { PLEIN: 'Plein', VIDE: 'Vide' },
  containerCategory: { standard: 'Standard', reefer: 'Frigorifique (reefer)', open_top: 'Open top', flat_rack: 'Flat rack', conteneur_citerne: 'Citerne' },
  clientType: { intermediaire: 'Intermédiaire', imp_exp: 'IMP/EXP', hinterland: 'Hinterland', particulier: 'Particulier' },
  vehicleType: { TRACTEUR_SEMI: 'Tracteur + semi-remorque', PORTEUR: 'Camion porteur', REMORQUE: 'Remorque (ancien type)' },
  driverStatus: { actif: 'Actif', inactif: 'Inactif' },
};

// Libellé, forme de la valeur et genre (« non renseigné(e) ») de chaque champ suivi, dans
// l'ordre du message. kind : text, date, datetime, ref (changé, sans identifiant), enum, km, l, fcfa,
// phone (groupé comme à l'écran).
const field = (key, label, kind = 'text', { feminine = false, values } = {}) => ({ key, label, kind, feminine, values });
const RECORD_FIELDS = {
  containers: [
    field('container_number', 'Numéro'),
    field('type', 'Type'),
    field('state', 'État', 'enum', { values: ENUMS.containerState }),
    field('category', 'Catégorie', 'enum', { feminine: true, values: ENUMS.containerCategory }),
    field('booking_id', 'Booking', 'ref'),
    field('client_id', 'Expéditeur', 'ref'),
    field('consignee_client_id', 'Destinataire', 'ref'),
    field('merchandise', 'Marchandise', 'text', { feminine: true }),
    field('arrival_datetime', 'Arrivée', 'datetime', { feminine: true }),
  ],
  clients: [
    field('name', 'Nom'),
    field('code', 'Code'),
    field('type', 'Catégorie', 'enum', { feminine: true, values: ENUMS.clientType }),
    field('phone', 'Téléphone', 'phone'),
    field('phone_2', 'Second téléphone', 'phone'),
    field('email', 'E-mail'),
    field('country', 'Pays'),
    field('region', 'Région', 'text', { feminine: true }),
    field('city', 'Ville', 'text', { feminine: true }),
    field('street', 'Rue', 'text', { feminine: true }),
  ],
  vehicles: [
    field('plate_number', 'Immatriculation', 'text', { feminine: true }),
    field('trailer_plate_number', 'Semi-remorque', 'text', { feminine: true }),
    field('type', 'Type', 'enum', { values: ENUMS.vehicleType }),
    field('brand', 'Marque', 'text', { feminine: true }),
    field('model', 'Modèle'),
    field('year', 'Année', 'text', { feminine: true }),
    field('mileage', 'Kilométrage', 'km'),
  ],
  drivers: [
    field('first_name', 'Prénom'),
    field('last_name', 'Nom'),
    field('phone', 'Téléphone', 'phone'),
    field('email', 'E-mail'),
    field('permit_number', 'Permis'),
    field('permit_category', 'Catégorie du permis', 'text', { feminine: true }),
    field('permit_expiry', 'Expiration du permis', 'date', { feminine: true }),
    field('status', 'Statut', 'enum', { values: ENUMS.driverStatus }),
  ],
  fuel_transactions: [
    field('vehicle_id', 'Véhicule', 'plate'),
    field('transaction_date', 'Date du plein', 'date', { feminine: true }),
    field('quantity_liters', 'Quantité', 'l', { feminine: true }),
    field('amount', 'Montant', 'fcfa'),
    field('mileage', 'Kilométrage', 'km'),
    field('station', 'Station', 'text', { feminine: true }),
  ],
};

// Chaque sorte d'enregistrement : droit de lecture, catégorie, mots et chemins de l'écran.
const RECORDS = {
  containers: { permission: 'containers:read', category: 'conteneurs', slug: 'conteneur', noun: 'Conteneur', plural: 'conteneurs', path: '/containers' },
  clients: { permission: 'clients:read', category: 'clients', slug: 'client', noun: 'Client', plural: 'clients', path: '/clients' },
  vehicles: { permission: 'vehicles:read', category: 'vehicules', slug: 'vehicule', noun: 'Véhicule', plural: 'véhicules', path: '/vehicles' },
  drivers: { permission: 'drivers:read', category: 'chauffeurs', slug: 'chauffeur', noun: 'Chauffeur', plural: 'chauffeurs', path: '/drivers' },
  fuel_transactions: { permission: 'fuel:read', category: 'carburant', slug: 'plein', noun: 'Plein', plural: 'pleins', path: '/fuel' },
  bookings: { permission: 'bookings:read', category: 'bookings', slug: 'booking', noun: 'Booking', plural: 'bookings', path: '/bookings' },
};

/** Valeur lisible d'un champ (jamais d'identifiant technique). */
function fieldValue(spec, value) {
  if (value === null || value === undefined || value === '') return spec.feminine ? 'non renseignée' : 'non renseigné';
  switch (spec.kind) {
    case 'date':
      return frDate(value);
    case 'datetime':
      return frDateTime(value);
    case 'enum':
      return spec.values[value] ?? String(value);
    case 'km':
      return withUnit(value, 'km');
    case 'l':
      return withUnit(value, 'L');
    case 'fcfa':
      return withUnit(value, 'FCFA');
    case 'phone':
      return formatPhone(value);
    default:
      return String(value);
  }
}

/** « Type : 20FT → 40HC », ou « Destinataire : changé » pour un lien vers un autre enregistrement. */
function describeChange(spec, change) {
  if (spec.kind === 'ref') return `${spec.label} : changé`;
  if (spec.kind === 'plate') {
    const from = change.from_plate_number ?? (change.from == null ? null : 'un autre véhicule');
    const to = change.to_plate_number ?? (change.to == null ? null : 'un autre véhicule');
    return `${spec.label} : ${fieldValue(spec, from)} → ${fieldValue(spec, to)}`;
  }
  return `${spec.label} : ${fieldValue(spec, change.from)} → ${fieldValue(spec, change.to)}`;
}

/** Ce qui nomme l'enregistrement : son numéro, sa plaque, son nom ; un plein par sa date. */
function recordName(resource, details) {
  if (resource === 'fuel_transactions') {
    const plate = details.label ? ` (${details.label})` : '';
    return details.transaction_date ? `du ${frDate(details.transaction_date)}${plate}` : plate.trim();
  }
  return details.label ?? '';
}

const titled = (record, name, rest) => [record.noun, name, rest].filter(Boolean).join(' ');

/**
 * Événements de ses enregistrements par d'autres comptes (`entries` : du plus ancien au plus
 * récent), pour les seules sortes qu'il peut lire. Par enregistrement : une modification fusionnée
 * (première valeur → dernière ; rien si tout est revenu), ou sa suppression (qui remplace la
 * modification : le lien mènerait à « introuvable »), et chaque annulation de traitement. Au-delà
 * de 3 enregistrements d'une même sorte : une notification de groupe vers la liste.
 */
function recordEvents(entries, can, userId) {
  // Son enregistrement, ou un enregistrement sans auteur connu (importé) que l'on peut lire.
  const isOwn = (entry) => String(entry.details?.created_by ?? '') === String(userId);
  const updates = new Map();
  const deletions = new Map();
  const unprocessed = [];
  entries.forEach((entry) => {
    const record = RECORDS[entry.resource];
    if (!record || !can(record.permission)) return;
    const key = `${entry.resource}:${entry.resource_id}`;
    const details = entry.details ?? {};
    if (entry.action.endsWith('.delete')) {
      deletions.set(key, entry);
      return;
    }
    if (entry.action === 'container.unprocess') {
      unprocessed.push(entry);
      return;
    }
    const diff = entry.resource === 'fuel_transactions' ? details.changes : details.diff;
    if (!diff || typeof diff !== 'object') return;
    const current = updates.get(key) ?? { entry, from: {}, to: {}, actors: [], count: 0, own: isOwn(entry) };
    Object.entries(diff).forEach(([name, change]) => {
      if (!change || typeof change !== 'object') return;
      if (!(name in current.from)) current.from[name] = change;
      current.to[name] = change;
    });
    const actor = entry.actor_name ?? 'un compte supprimé';
    if (!current.actors.includes(actor)) current.actors.push(actor);
    updates.set(key, { ...current, entry, count: current.count + 1 });
  });

  const modified = {};
  updates.forEach(({ entry, from, to, actors, count, own }, key) => {
    if (deletions.has(key)) return;
    const record = RECORDS[entry.resource];
    const parts = (RECORD_FIELDS[entry.resource] ?? [])
      .filter((spec) => spec.key in to)
      .map((spec) => {
        // Première valeur d'avant, dernière valeur d'après (mêmes clés pour la plaque d'un plein).
        const change = { from: from[spec.key].from, to: to[spec.key].to, from_plate_number: from[spec.key].from_plate_number, to_plate_number: to[spec.key].to_plate_number };
        return String(change.from ?? '') === String(change.to ?? '') ? null : describeChange(spec, change);
      })
      .filter(Boolean);
    if (parts.length === 0) return;
    const when = frDateTime(entry.created_at);
    const name = recordName(entry.resource, entry.details ?? {});
    (modified[entry.resource] ??= []).push({
      entry,
      name,
      actors,
      own,
      notification: notification({
        id: `${record.slug}_modifie:${entry.resource_id}:${entry.id}`,
        type: `${record.slug}_modifie`,
        category: record.category,
        severity: 'info',
        title: titled(record, name, `modifié par ${joinNames(actors)}`),
        message: `${parts.join(' · ')}. ${count > 1 ? `Dernière modification le ${when}` : `Le ${when}`}.`,
        link: { to: `${record.path}/${entry.resource_id}`, label: `Voir le ${record.noun.toLowerCase()}` },
        date: entry.created_at,
      }),
    });
  });

  const deleted = {};
  deletions.forEach((entry) => {
    const record = RECORDS[entry.resource];
    const name = recordName(entry.resource, entry.details ?? {});
    const actor = entry.actor_name ?? 'un compte supprimé';
    const own = isOwn(entry);
    (deleted[entry.resource] ??= []).push({
      entry,
      name,
      actors: [actor],
      own,
      notification: notification({
        id: `${record.slug}_supprime:${entry.resource_id}:${entry.id}`,
        type: `${record.slug}_supprime`,
        category: record.category,
        severity: 'warning',
        title: titled(record, name, `supprimé par ${actor}`),
        message: `${own ? 'Vous l’aviez enregistré ; il' : 'Il'} n’apparaît plus dans la liste. Le ${frDateTime(entry.created_at)}.`,
        link: { to: record.path, label: `Voir les ${record.plural}` },
        date: entry.created_at,
      }),
    });
  });

  const cancelled = unprocessed
    .filter((entry) => !deletions.has(`${entry.resource}:${entry.resource_id}`))
    .map((entry) => {
      const details = entry.details ?? {};
      const reason = details.reason ? ` : « ${details.reason} »` : '';
      return notification({
        id: `traitement_annule:${entry.resource_id}:${entry.id}`,
        type: 'traitement_annule',
        category: 'conteneurs',
        severity: 'warning',
        title: `Traitement annulé : conteneur ${details.label ?? ''}`.trim(),
        message: `Par ${entry.actor_name ?? 'un compte supprimé'} le ${frDateTime(entry.created_at)}${reason}. Le conteneur est de nouveau à traiter.`,
        link: { to: `/containers/${entry.resource_id}`, label: 'Voir le conteneur' },
        date: entry.created_at,
      });
    });

  // Plus de 3 enregistrements d'une même sorte : une seule notification, vers la liste.
  const grouped = (byResource, verb) =>
    Object.entries(byResource).flatMap(([resource, items]) => {
      const record = RECORDS[resource];
      const type = `${record.slug}_${verb === 'modifiés' ? 'modifie' : 'supprime'}`;
      return detailedOrGrouped(items, {
        single: (item) => item.notification,
        group: (all, total) => {
          const actors = [...new Set(all.flatMap((item) => item.actors))];
          const latest = all.reduce((last, item) => (new Date(item.entry.created_at) > new Date(last.entry.created_at) ? item : last));
          return {
            id: `${type}:groupe:${fingerprint(all.map((item) => item.notification.id))}`,
            type,
            category: record.category,
            severity: verb === 'modifiés' ? 'info' : 'warning',
            // « que vous avez enregistrés » seulement si chacun l'est (sinon : importés, partagés).
            title: `${total} ${record.plural} ${all.every((item) => item.own) ? 'que vous avez enregistrés ' : ''}ont été ${verb}`,
            message: `${preview(all.map((item) => item.name))}. Par ${joinNames(actors)}.`,
            link: { to: record.path, label: `Voir les ${record.plural}` },
            date: latest.entry.created_at,
            count: total,
          };
        },
      });
    });

  // Les plus récentes d'abord, à gravité égale (tri stable de computeFor).
  const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date);
  return [...grouped(deleted, 'supprimés'), ...cancelled, ...grouped(modified, 'modifiés')].sort(byDateDesc);
}

// ---------------------------------------------------------------------------
// Fichiers d'import partagés avec le compte
// ---------------------------------------------------------------------------

function sharedFiles(rows) {
  const type = 'fichier_partage';
  const link = { to: '/import?partage=moi', label: 'Voir les fichiers partagés' };
  return detailedOrGrouped(rows, {
    single: (row) =>
      notification({
        id: `${type}:${row.file_id}`,
        type,
        category: 'imports',
        severity: 'info',
        title: `Fichier partagé avec vous : ${row.file_name}`,
        message: `${row.shared_by_name ?? 'Un compte'} vous l’a partagé le ${frDateTime(row.created_at)}. Vous pouvez le télécharger ou reprendre son import.`,
        link,
        date: row.created_at,
      }),
    group: (all, total) => ({
      id: `${type}:groupe:${fingerprint(all.map((row) => row.file_id))}`,
      type,
      category: 'imports',
      severity: 'info',
      title: `${total} fichiers partagés avec vous`,
      message: `${preview(all.map((row) => row.file_name), total)}. Retrouvez-les dans l’historique de la page d’import.`,
      link,
      date: all[0].created_at,
      count: total,
    }),
  });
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
  // Ce que d'autres ont fait sur ses enregistrements : seulement s'il peut en lire une sorte.
  if (Object.values(RECORDS).some((record) => can(record.permission))) {
    sources.push(() => auditLogModel.findRecordEvents(user.id, since).then((entries) => recordEvents(entries, can, user.id)));
  }
  // Fichiers partagés : seulement pour qui a accès à la page d'import (où ils se trouvent).
  if (can('imports:create')) {
    sources.push(() => importFileModel.findSharedWith(user.id, since).then(sharedFiles));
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
