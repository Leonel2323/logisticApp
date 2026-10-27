// Règles du tableau de bord côté écran : période lue dans l'URL, comparaison avec la période
// précédente, fraîcheur des données après une écriture. Les KPI eux-mêmes sont calculés par le
// serveur (GET /dashboard/operations…) : l'écran ne refait jamais un calcul métier.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Périodes proposées, en jours (aujourd'hui compris) ; « perso » = dates choisies. */
export const PERIOD_PRESETS = Object.freeze(['7', '30', '90', '365']);
export const DEFAULT_PRESET = '30';
export const CUSTOM_PRESET = 'perso';
// Même borne que le serveur (constants/dashboard.js, MAX_PERIOD_DAYS).
export const MAX_PERIOD_DAYS = 366;

const toUtc = (day) => {
  const [, year, month, date] = day.match(DAY);
  return Date.UTC(Number(year), Number(month) - 1, Number(date));
};

/** Jour réel du calendrier, au format AAAA-MM-JJ (le 30 février est refusé). */
export function isCalendarDay(value) {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  return new Date(toUtc(value)).toISOString().slice(0, 10) === value;
}

/** Jour décalé de `days` jours (calcul en UTC : aucun décalage de fuseau). */
export function shiftDay(day, days) {
  return new Date(toUtc(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Nombre de jours de `from` à `to`, bornes incluses. */
export const periodLength = (from, to) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000) + 1;

function presetPeriod(preset, today) {
  const days = Number(preset);
  return { preset, date_from: shiftDay(today, -(days - 1)), date_to: today, days };
}

/**
 * Période de l'URL (`periode`, `du`, `au`), nettoyée : une valeur que le serveur refuserait
 * (date impossible, ordre inversé, plus d'un an) donne la période par défaut, jamais un 400.
 * @param {URLSearchParams} searchParams
 * @param {string} today - AAAA-MM-JJ à Douala
 */
export function readPeriod(searchParams, today) {
  const preset = searchParams.get('periode');
  if (PERIOD_PRESETS.includes(preset)) return presetPeriod(preset, today);
  if (preset === CUSTOM_PRESET) {
    const from = searchParams.get('du');
    const to = searchParams.get('au');
    if (isCalendarDay(from) && isCalendarDay(to) && from <= to) {
      const days = periodLength(from, to);
      if (days <= MAX_PERIOD_DAYS) return { preset, date_from: from, date_to: to, days };
    }
  }
  return presetPeriod(DEFAULT_PRESET, today);
}

/** Paramètres d'URL d'une période (la période par défaut laisse l'URL propre). */
export function periodSearch(preset, { du, au } = {}) {
  if (preset === DEFAULT_PRESET) return {};
  if (preset === CUSTOM_PRESET) return { periode: preset, du, au };
  return { periode: preset };
}

/**
 * Évolution d'un flux par rapport à la période précédente. Sans valeur précédente (0), aucun
 * pourcentage n'est inventé : « new » si quelque chose est apparu.
 * @param {{ current: number, previous: number }|null} pair
 */
export function compare(pair) {
  if (!pair || !Number.isFinite(pair.current) || !Number.isFinite(pair.previous)) return null;
  const difference = pair.current - pair.previous;
  if (pair.previous === 0) return { direction: difference > 0 ? 'new' : 'flat', difference, percent: null };
  const percent = Math.round((difference / pair.previous) * 100);
  return { direction: difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat', difference, percent };
}

/**
 * Fraîcheur après écriture. Le serveur garde chaque bloc 5 minutes en cache : une lecture qui suit
 * une écriture de l'application (conteneur sorti, booking créé…) demande un recalcul (`refresh=1`),
 * sinon l'écran montrerait l'état d'avant. Un compteur d'écritures (pas une heure : deux
 * événements dans la même milliseconde restent ordonnés) ; `take` note les écritures déjà vues.
 */
export function createFreshness() {
  let writes = 0;
  const seen = new Map();
  return {
    noteWrite() {
      writes += 1;
    },
    take(key, { force = false } = {}) {
      const fresh = force || writes > (seen.get(key) ?? 0);
      seen.set(key, writes);
      return fresh;
    },
  };
}

/** Instance partagée : les écritures sont notées par le client React Query (queryClient.js). */
export const dashboardFreshness = createFreshness();
