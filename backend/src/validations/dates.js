const Joi = require('joi');

const TIME_ZONE = 'Africa/Douala';

/**
 * Vrai jour du calendrier au format AAAA-MM-JJ. JavaScript accepte « 2026-02-30 » en le
 * décalant au 2 mars, alors que PostgreSQL le refuserait (500) : la date relue doit être identique.
 */
function isCalendarDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Date du jour à Douala, au format AAAA-MM-JJ. */
function todayInDouala(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Schéma Joi d'une journée AAAA-MM-JJ (gardée en chaîne, sans fuseau).
 * @param {string} label - ex. « La date de début »
 * @param {{ notInFuture?: boolean }} [options] - refuser une date postérieure à aujourd'hui (Douala)
 */
function daySchema(label, { notInFuture = false } = {}) {
  return Joi.string()
    .custom((value, helpers) => {
      if (!isCalendarDay(value)) return helpers.error('day.format');
      if (notInFuture && value > todayInDouala()) return helpers.error('day.future');
      return value;
    })
    .messages({
      'string.base': `${label} doit être une date au format AAAA-MM-JJ.`,
      'string.empty': `${label} est requise.`,
      'day.format': `${label} doit être une date au format AAAA-MM-JJ.`,
      'day.future': `${label} ne peut pas être dans le futur.`,
      'any.required': `${label} est requise.`,
    });
}

module.exports = { isCalendarDay, todayInDouala, daySchema, TIME_ZONE };
