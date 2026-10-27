// Période des tableaux de bord : journées entières à l'heure de Douala, bornes incluses.
// Sans dépendance aux modèles : partagée par dashboardService et dashboardOperationsService.
const { isCalendarDay } = require('../validations/dates');
const { doualaToday, addDays, daysBetween } = require('../constants/drivers');
const { DEFAULT_PERIOD_DAYS, MAX_PERIOD_DAYS } = require('../constants/dashboard');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const isAbsent = (value) => value === undefined || value === null || value === '';

function parseDay(value, label) {
  if (isAbsent(value)) return null;
  if (typeof value !== 'string' || !isCalendarDay(value)) throw httpError(400, `${label} doit être une date au format AAAA-MM-JJ.`);
  return value;
}

/**
 * Période demandée, en journées entières à l'heure de Douala, bornes incluses. Par défaut les
 * 30 derniers jours, aujourd'hui compris. Une seule borne suffit : la fin vaut alors aujourd'hui,
 * ou le début 29 jours avant la fin.
 * @returns {{ date_from: string, date_to: string, days: number }}
 */
function resolvePeriod(filters = {}, today = doualaToday()) {
  const given = filters ?? {};
  const requestedFrom = parseDay(given.date_from, 'La date de début');
  const requestedTo = parseDay(given.date_to, 'La date de fin');

  const dateTo = requestedTo ?? today;
  const dateFrom = requestedFrom ?? addDays(dateTo, -(DEFAULT_PERIOD_DAYS - 1));
  if (dateFrom > dateTo) throw httpError(400, 'La date de début ne peut pas être postérieure à la date de fin.');

  const days = daysBetween(dateFrom, dateTo) + 1;
  if (days > MAX_PERIOD_DAYS) throw httpError(400, `La période ne peut pas dépasser ${MAX_PERIOD_DAYS} jours.`);
  return { date_from: dateFrom, date_to: dateTo, days };
}

module.exports = { resolvePeriod };
