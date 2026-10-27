// Paramètres de la facturation (TVA, seuils d'alerte, identité légale, date de démarrage). Chaque
// modification ajoute une version datée ; un document émis garde la valeur en vigueur à sa date.
const settingModel = require('../models/settingModel');
const { SETTING_KEYS } = require('../constants/billing');
const { VALUE_SCHEMAS } = require('../validations/settingValidation');
const { todayInDouala } = require('../validations/dates');
const { effectiveVatRate } = require('./billingMath');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** Valeur en vigueur le jour donné (aujourd'hui à Douala par défaut). Un paramètre absent est une panne. */
async function getCurrent(key, day = todayInDouala(), trx) {
  const row = await settingModel.findCurrent(key, day, trx);
  if (!row) throw httpError(500, `Paramètre « ${key} » absent : la migration de facturation n'est pas appliquée.`);
  return row.value;
}

function describe(row) {
  if (!row) return null;
  const entry = { value: row.value, effective_from: row.effective_from };
  if (row.key === 'vat') entry.effective_rate = effectiveVatRate(row.value);
  return entry;
}

/** Tous les paramètres : valeur en vigueur, date d'effet et changement programmé éventuel. */
async function overview() {
  const today = todayInDouala();
  const [current, upcoming] = await Promise.all([settingModel.findAllCurrent(today), settingModel.findUpcoming(today)]);
  const result = { today };
  SETTING_KEYS.forEach((key) => {
    const entry = describe(current.find((row) => row.key === key));
    if (!entry) return;
    entry.upcoming = describe(upcoming.find((row) => row.key === key));
    if (key === 'billing_start_date') entry.started = entry.value.date <= today;
    result[key] = entry;
  });
  return result;
}

/**
 * Nouvelle version d'un paramètre, jamais dans le passé.
 * @param {{ id: number }} actor - l'admin (settings:update)
 */
async function addVersion(actor, key, value, effectiveFrom, trx) {
  if (!SETTING_KEYS.includes(key)) throw httpError(400, 'Paramètre inconnu.');
  const today = todayInDouala();
  if (effectiveFrom < today) {
    throw httpError(400, `La date d'effet ne peut pas être antérieure à aujourd'hui (${today}).`);
  }

  const { error, value: checked } = VALUE_SCHEMAS[key].validate(value, { abortEarly: true, convert: true });
  if (error) throw httpError(400, error.details[0].message);

  let stored = checked;
  if (key === 'legal_identity') stored = { ...checked, is_example: false };
  if (key === 'billing_start_date') {
    const current = await settingModel.findCurrent('billing_start_date', today, trx);
    const started = current?.value?.date;
    if (started && started <= today) {
      throw httpError(409, `La facturation a démarré le ${started} : sa date de démarrage ne change plus.`);
    }
    // Démarrage immédiat permis : la facturation est alors en service dès aujourd'hui.
    if (checked.date < today) throw httpError(400, 'La date de démarrage ne peut pas être antérieure à aujourd’hui.');
  }

  return settingModel.insert({ key, value: stored, effective_from: effectiveFrom, created_by: actor.id }, trx);
}

function history(key) {
  return settingModel.findHistory(key);
}

module.exports = { getCurrent, overview, addVersion, history };
