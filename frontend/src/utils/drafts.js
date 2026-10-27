import { formatDate } from './date';

/**
 * Brouillons de création : formulaires concernés (alignés sur le serveur, constants/drafts.js),
 * leur nom en clair et leur page de création.
 */
export const DRAFT_RESOURCES = {
  bookings: { singular: 'booking', plural: 'bookings', newPath: '/bookings/new', newTitle: 'Nouveau booking' },
  containers: { singular: 'conteneur', plural: 'conteneurs', newPath: '/containers/new', newTitle: 'Nouveau conteneur' },
  clients: { singular: 'client', plural: 'clients', newPath: '/clients/new', newTitle: 'Nouveau client' },
  vehicles: { singular: 'véhicule', plural: 'véhicules', newPath: '/vehicles/new', newTitle: 'Nouveau véhicule' },
  drivers: { singular: 'chauffeur', plural: 'chauffeurs', newPath: '/drivers/new', newTitle: 'Nouveau chauffeur' },
  fuel: { singular: 'ravitaillement', plural: 'ravitaillements', newPath: '/fuel/new', newTitle: 'Nouveau ravitaillement' },
  billing_files: { singular: 'dossier', plural: 'dossiers', newPath: '/facturation/dossiers/nouveau', newTitle: 'Nouveau dossier' },
};

// Paramètre d'URL du brouillon repris (ex. /bookings/new?brouillon=12).
export const DRAFT_PARAM = 'brouillon';

// Mêmes bornes que le serveur (draftValidation) : au-delà, la saisie est refusée.
const KEY_PATTERN = /^[a-z][a-z0-9_]{0,49}$/;
const VALUE_MAX = 2000;
const LABEL_MAX = 120;

const text = (value) => (typeof value === 'string' ? value.trim() : value == null ? '' : String(value));
const joined = (...parts) => parts.map(text).filter(Boolean).join(' · ');

// Titre lisible de chaque brouillon, tiré de sa saisie ; vide → « Brouillon sans titre » (serveur).
const LABELS = {
  bookings: (values) => joined(values.booking_number?.toUpperCase?.(), values.shipping_company),
  containers: (values) => text(values.container_number).toUpperCase(),
  clients: (values) => text(values.name),
  vehicles: (values) => text(values.plate_number).toUpperCase(),
  drivers: (values) => [text(values.first_name), text(values.last_name)].filter(Boolean).join(' '),
  fuel: (values) => (values.transaction_date ? `Plein du ${formatDate(values.transaction_date)}` : ''),
  billing_files: (values) => joined(text(values.legacy_ref).toUpperCase(), text(values.bl_number).toUpperCase()),
};

/** Titre d'un brouillon (120 caractères au plus). */
export function draftLabel(resource, values) {
  return (LABELS[resource]?.(values) ?? '').slice(0, LABEL_MAX);
}

const isPlain = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value);

/** Saisie du formulaire → contenu du brouillon : champs simples seulement, tels que saisis. */
export function toDraftData(values) {
  const data = {};
  Object.entries(values).forEach(([key, value]) => {
    if (!KEY_PATTERN.test(key) || value === undefined || !isPlain(value)) return;
    data[key] = typeof value === 'string' ? value.slice(0, VALUE_MAX) : value;
  });
  return data;
}

/**
 * Valeurs de départ d'un formulaire repris d'un brouillon : seuls les champs connus du
 * formulaire sont repris (un champ disparu entre-temps est ignoré), un vide reste vide.
 */
export function mergeDraft(defaults, data = {}) {
  const values = { ...defaults };
  Object.keys(defaults).forEach((key) => {
    if (!(key in data) || !isPlain(data[key])) return;
    const value = data[key];
    values[key] = value === null ? '' : typeof defaults[key] === 'string' && typeof value !== 'string' ? String(value) : value;
  });
  return values;
}
