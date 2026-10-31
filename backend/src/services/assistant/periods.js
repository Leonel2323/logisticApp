// Périodes nommées de l'assistant (« ce mois-ci », « la semaine dernière ») converties en journées de Douala
// pour le tableau de bord (date_from, date_to). Le modèle choisit un nom ; le serveur calcule les dates.

const PERIODS = Object.freeze([
  'aujourd_hui',
  'hier',
  '7_derniers_jours',
  '30_derniers_jours',
  'semaine_courante',
  'semaine_precedente',
  'mois_courant',
  'mois_precedent',
  'trimestre_courant',
  'trimestre_precedent',
  'annee_courante',
]);

const toDate = (day) => new Date(`${day}T00:00:00Z`);
const toDay = (date) => date.toISOString().slice(0, 10);
const addDays = (day, days) => {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + days);
  return toDay(date);
};
const monthStart = (year, month) => toDay(new Date(Date.UTC(year, month, 1)));
const monthEnd = (year, month) => toDay(new Date(Date.UTC(year, month + 1, 0)));

/**
 * @param {{ periode?: string, date_debut?: string, date_fin?: string }} args paramètres validés de la fonction
 * @param {string} today journée de Douala (AAAA-MM-JJ)
 * @returns {{ date_from?: string, date_to?: string }} vide : période par défaut de l'écran (30 derniers jours)
 */
function resolvePeriod({ periode, date_debut: from, date_fin: to }, today) {
  if (from || to) return { ...(from && { date_from: from }), ...(to && { date_to: to }) };
  const date = toDate(today);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  const quarter = Math.floor(month / 3) * 3;
  switch (periode) {
    case 'aujourd_hui':
      return { date_from: today, date_to: today };
    case 'hier':
      return { date_from: addDays(today, -1), date_to: addDays(today, -1) };
    case '7_derniers_jours':
      return { date_from: addDays(today, -6), date_to: today };
    case '30_derniers_jours':
      return { date_from: addDays(today, -29), date_to: today };
    case 'semaine_courante':
      return { date_from: addDays(today, -mondayOffset), date_to: today };
    case 'semaine_precedente':
      return { date_from: addDays(today, -mondayOffset - 7), date_to: addDays(today, -mondayOffset - 1) };
    case 'mois_courant':
      return { date_from: monthStart(year, month), date_to: today };
    case 'mois_precedent':
      return { date_from: monthStart(year, month - 1), date_to: monthEnd(year, month - 1) };
    case 'trimestre_courant':
      return { date_from: monthStart(year, quarter), date_to: today };
    case 'trimestre_precedent':
      return { date_from: monthStart(year, quarter - 3), date_to: monthEnd(year, quarter - 1) };
    case 'annee_courante':
      return { date_from: monthStart(year, 0), date_to: today };
    default:
      return {};
  }
}

module.exports = { PERIODS, resolvePeriod };
