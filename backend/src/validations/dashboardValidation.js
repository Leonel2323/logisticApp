const Joi = require('joi');
const { daySchema } = require('./dates');
const { daysBetween } = require('../constants/drivers');
const { MAX_PERIOD_DAYS } = require('../constants/dashboard');

// Période du tableau de bord : deux journées AAAA-MM-JJ à l'heure de Douala, bornes incluses.
// Chacune est facultative (le service prend alors les 30 derniers jours) ; une valeur vide vaut
// « absente ». Le futur est permis pour la fin. Le service contrôle aussi la période : il est
// appelé ailleurs que par cette route, et le cas d'une seule borne n'est jugé qu'avec « aujourd'hui ».
const period = Joi.object({
  date_from: daySchema('La date de début').empty(''),
  date_to: daySchema('La date de fin').empty(''),
})
  .custom((value, helpers) => {
    if (!value.date_from || !value.date_to) return value;
    if (value.date_from > value.date_to) return helpers.error('period.order');
    if (daysBetween(value.date_from, value.date_to) + 1 > MAX_PERIOD_DAYS) return helpers.error('period.length');
    return value;
  })
  .messages({
    'period.order': 'La date de début ne peut pas être postérieure à la date de fin.',
    'period.length': `La période ne peut pas dépasser ${MAX_PERIOD_DAYS} jours.`,
  });

// Bouton « Actualiser » du pilotage : recalcule malgré le cache (1 / true). Absent = non.
const refresh = Joi.boolean().truthy('1').falsy('0').default(false).messages({
  'boolean.base': 'Le paramètre « refresh » doit valoir 1 ou 0.',
});

const operationsPeriod = period.keys({ refresh });
const refreshOnly = Joi.object({ refresh });

module.exports = { period, operationsPeriod, refreshOnly };
