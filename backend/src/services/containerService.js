const containerModel = require('../models/containerModel');
const { hasPermission } = require('../config/permissions');

function forbidden(message) {
  return Object.assign(new Error(message), { status: 403 });
}

/** Création : l'auteur est l'utilisateur connecté, jamais une valeur du payload. */
async function createContainer(actor, data, trx) {
  return containerModel.create({ ...data, created_by: actor.id }, trx);
}

/**
 * Modification. Sans containers:update_any (operator), seulement ses propres conteneurs non
 * traités : la ligne est verrouillée pour qu'elle ne soit pas traitée entre le contrôle et
 * la mise à jour.
 * @returns le conteneur modifié, ou null s'il n'existe pas.
 */
async function updateContainer(actor, id, data, trx) {
  if (!hasPermission(actor, 'containers:update_any')) {
    const existing = await containerModel.lockById(id, trx);
    if (!existing) return null;
    if (existing.created_by !== actor.id || existing.is_processed) {
      throw forbidden('Vous ne pouvez modifier que les conteneurs que vous avez créés et qui ne sont pas encore traités.');
    }
  }
  return containerModel.update(id, data, trx);
}

module.exports = { createContainer, updateContainer };
