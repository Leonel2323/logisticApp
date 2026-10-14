/**
 * Formate une date d'API ("YYYY-MM-DD") en JJ/MM/AAAA.
 * Découpe la chaîne plutôt que de passer par new Date(), qui l'interpréterait
 * en UTC et afficherait la veille selon le fuseau du navigateur.
 * @param {string|null|undefined} value
 * @returns {string}
 */
export function formatDate(value) {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

/** Date du jour à Douala (AAAA-MM-JJ), la même référence que le serveur. */
export function todayInDouala(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// Douala est à UTC+1 toute l'année (heure d'Afrique de l'Ouest, sans heure d'été).
const DOUALA_OFFSET = '+01:00';
const DATETIME_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

const doualaParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Douala',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Composants (année, mois, jour, heure, minute) d'un instant à Douala, ou null. */
function partsInDouala(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(doualaParts.formatToParts(date).map(({ type, value: part }) => [type, part]));
}

/**
 * Valeur d'un champ datetime-local ("AAAA-MM-JJTHH:mm") lue à l'heure de Douala,
 * quel que soit le fuseau du navigateur → horodatage ISO avec décalage pour l'API.
 * @returns {string|null} null si la valeur est vide ou mal formée.
 */
export function doualaLocalToISO(value) {
  if (!value || !DATETIME_LOCAL.test(value)) return null;
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  return `${withSeconds}${DOUALA_OFFSET}`;
}

/** Horodatage de l'API → valeur d'un champ datetime-local à l'heure de Douala ('' sans date valide). */
export function isoToDoualaLocal(value) {
  const p = partsInDouala(value);
  return p ? `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` : '';
}

/** Horodatage de l'API → « JJ/MM/AAAA HH:mm » à l'heure de Douala (— sans date valide). */
export function formatDateTime(value) {
  const p = partsInDouala(value);
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}` : '—';
}
