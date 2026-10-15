const notificationService = require('../services/notificationService');
const { success } = require('../utils/apiResponse');

// Ouvert à tout utilisateur connecté : chaque source est filtrée par sa propre permission
// (notificationService), jamais par l'écran. Les écritures ne portent que sur l'état de lecture
// du compte connecté ; elles répondent le nouvel état complet (un seul aller-retour).

async function list(req, res, next) {
  try {
    return success(res, await notificationService.listFor(req.user));
  } catch (err) {
    return next(err);
  }
}

async function markRead(req, res, next) {
  try {
    return success(res, await notificationService.markRead(req.user, req.body.ids));
  } catch (err) {
    return next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    return success(res, await notificationService.markAllRead(req.user));
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, markRead, markAllRead };
