const draftModel = require('../models/draftModel');
const { hasPermission } = require('../config/permissions');
const { DRAFT_PERMISSIONS, DRAFT_RESOURCES, DRAFTS_PER_RESOURCE_MAX } = require('../constants/drafts');

// Brouillons de création : chacun n'appartient qu'à son auteur, et un formulaire n'accepte des
// brouillons que de qui peut créer cette ressource (un opérateur n'a pas de brouillon de booking).

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const NOT_FOUND = 'Brouillon introuvable.';

/** Formulaires dont le compte peut garder des brouillons. */
function allowedResources(user) {
  return DRAFT_RESOURCES.filter((resource) => hasPermission(user, DRAFT_PERMISSIONS[resource]));
}

function assertAllowed(user, resource) {
  if (!allowedResources(user).includes(resource)) {
    throw httpError(403, 'Accès refusé : vous ne pouvez pas créer ce type de fiche.');
  }
}

async function list(user, { resource } = {}) {
  if (resource) assertAllowed(user, resource);
  return draftModel.listForUser(user.id, resource ? [resource] : allowedResources(user));
}

async function get(user, id) {
  const draft = await draftModel.findOwned(id, user.id);
  if (!draft) throw httpError(404, NOT_FOUND);
  assertAllowed(user, draft.resource);
  return draft;
}

async function create(user, { resource, label, data }) {
  assertAllowed(user, resource);
  if ((await draftModel.countFor(user.id, resource)) >= DRAFTS_PER_RESOURCE_MAX) {
    throw httpError(
      409,
      `Vous avez déjà ${DRAFTS_PER_RESOURCE_MAX} brouillons pour ce formulaire : terminez-en ou supprimez-en un avant d'en garder un autre.`
    );
  }
  return draftModel.create({ userId: user.id, resource, label, data });
}

async function update(user, id, changes) {
  const current = await draftModel.findOwned(id, user.id);
  if (!current) throw httpError(404, NOT_FOUND);
  assertAllowed(user, current.resource);
  const draft = await draftModel.update(id, user.id, changes);
  if (!draft) throw httpError(404, NOT_FOUND);
  return draft;
}

/** Supprimer son brouillon reste possible même sans droit de création (ménage de ses données). */
async function remove(user, id) {
  if (!(await draftModel.remove(id, user.id))) throw httpError(404, NOT_FOUND);
}

module.exports = { allowedResources, list, get, create, update, remove };
