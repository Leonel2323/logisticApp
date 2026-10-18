const userService = require('../services/userService');
const { success, failure } = require('../utils/apiResponse');

async function list(req, res, next) {
  try {
    const { data, pagination } = await userService.listUsers(req.query);
    return success(res, { users: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function stats(req, res, next) {
  try {
    return success(res, await userService.getStats());
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const user = await userService.getUser(req.params.id);
    if (!user) return failure(res, 'Utilisateur introuvable.', 404);
    return success(res, user);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const user = await userService.createUser(req.user, req.body);
    return success(res, user, 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const user = await userService.updateUser(req.user, Number(req.params.id), req.body);
    if (!user) return failure(res, 'Utilisateur introuvable.', 404);
    return success(res, user);
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const user = await userService.resetPassword(req.user, Number(req.params.id), req.body.temporary_password);
    if (!user) return failure(res, 'Utilisateur introuvable.', 404);
    return success(res, user);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, stats, detail, create, update, resetPassword };
