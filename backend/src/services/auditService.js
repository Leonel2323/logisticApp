const db = require('../config/db');
const auditLogModel = require('../models/auditLogModel');

// Clés jamais écrites dans le journal, à n'importe quelle profondeur.
const SECRET_KEY = /password|token|hash|secret/i;

/** Copie des détails sans aucun secret ; null si rien à garder. */
function sanitize(value) {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, nested]) => [key, sanitize(nested)])
    );
  }
  return value;
}

/**
 * Écrit une entrée. Avec `trx`, elle fait partie de la transaction de l'action :
 * si l'une échoue, aucune des deux n'est enregistrée.
 */
async function log({ userId = null, action, resource, resourceId = null, details, ip = null }, trx) {
  await auditLogModel.insert(
    {
      user_id: userId,
      action,
      resource,
      resource_id: resourceId == null ? null : String(resourceId),
      details: sanitize(details),
      ip,
    },
    trx
  );
}

/**
 * Exécute une action d'écriture et son entrée d'audit dans UNE transaction.
 * `work(trx)` fait l'écriture ; un résultat nul (introuvable) n'est pas journalisé.
 * @param {import('express').Request} req - auteur (req.user) et IP
 * @param {{ action: string, resource: string, resourceId?: string|number,
 *           details?: (result: any) => object, skip?: (result: any) => boolean }} spec
 * @param {(trx: any) => Promise<any>} work
 */
async function record(req, spec, work) {
  return db.transaction(async (trx) => {
    const result = await work(trx);
    // skip(result) : l'action n'a rien changé (modification sans effet) → rien à journaliser.
    if (!result || spec.skip?.(result)) return result;
    await log(
      {
        userId: req.user?.id ?? null,
        action: spec.action,
        resource: spec.resource,
        resourceId: spec.resourceId ?? result.id ?? null,
        details: spec.details ? spec.details(result) : undefined,
        ip: req.ip ?? null,
      },
      trx
    );
    return result;
  });
}

/**
 * Événement de sécurité sans action à protéger (connexion, refus d'accès) : hors
 * transaction, et une panne du journal ne doit jamais bloquer la réponse.
 */
async function logSafely(entry) {
  try {
    await log(entry);
  } catch (err) {
    console.error('[audit] entrée non enregistrée :', entry.action, err.message);
  }
}

module.exports = { sanitize, log, record, logSafely };
