const draftService = require('../services/draftService');
const { success } = require('../utils/apiResponse');

// Ouvert à tout utilisateur connecté : draftService n'accepte que ses propres brouillons, et
// seulement pour les formulaires de création qu'il a le droit d'utiliser.

async function list(req, res, next) {
  try {
    return success(res, await draftService.list(req.user, req.query));
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    return success(res, await draftService.get(req.user, req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    return success(res, await draftService.create(req.user, req.body), 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    return success(res, await draftService.update(req.user, req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    await draftService.remove(req.user, req.params.id);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, remove };
