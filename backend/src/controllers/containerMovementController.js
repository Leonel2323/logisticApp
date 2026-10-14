const containerMovementModel = require('../models/containerMovementModel');
const { success, failure } = require('../utils/apiResponse');

// Lecture seule : un mouvement s'écrit par POST /containers/:id/mark-processed et ne
// change que par POST /containers/:id/cancel-processing.

async function list(req, res, next) {
  try {
    const { data, pagination } = await containerMovementModel.findAll(req.query);
    return success(res, { movements: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const movement = await containerMovementModel.findById(req.params.id);
    if (!movement) return failure(res, 'Mouvement introuvable.', 404);
    return success(res, movement);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, getOne };
