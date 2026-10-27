import i18n from './index';

// Formats selon la langue de l'utilisateur. Les dates numériques (JJ/MM/AAAA) sont les mêmes en
// français et en anglais (Cameroun, usage britannique) : voir utils/date.js. Ici, ce qui change :
// nombres, montants, dates en toutes lettres.

const LOCALES = { fr: 'fr-FR', en: 'en-GB' };
const CURRENCY = 'XAF'; // franc CFA (CEMAC) ; le serveur envoie les montants en nombres, jamais en texte

/** Locale Intl de la langue en cours. */
export const currentLocale = () => LOCALES[i18n.resolvedLanguage ?? i18n.language] ?? LOCALES.fr;

/** Nombre avec les séparateurs de la langue (« 1 250 000 » / « 1,250,000 »). */
export function formatNumber(value, options) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat(currentLocale(), options).format(Number(value));
}

/** Montant en francs CFA, centimes seulement s'il y en a (« 1 250 000,50 FCFA »). */
export function formatAmount(value) {
  return formatNumber(value, { style: 'currency', currency: CURRENCY, minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Date en toutes lettres (« 19 octobre 2026 » / « 19 October 2026 »), à l'heure de Douala.
 * Un jour « AAAA-MM-JJ » est lu tel quel (jamais décalé par le fuseau du navigateur).
 * @param {string|Date|null|undefined} value
 */
export function formatLongDate(value) {
  if (!value) return '—';
  const match = typeof value === 'string' ? value.match(DAY_ONLY) : null;
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'long', timeZone: match ? 'UTC' : 'Africa/Douala' }).format(date);
}
