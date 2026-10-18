const db = require('../config/db');
const userModel = require('../models/userModel');
const { hashPassword, comparePassword } = require('./authService');
const { invalidateUser } = require('./currentUserService');
const audit = require('./auditService');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function assertImportDelegation(role, canImport) {
  if (canImport === true && role !== 'supervisor') {
    throw httpError(400, "La délégation de l'import Excel est réservée aux supervisors.");
  }
}

async function listUsers(filters) {
  return userModel.findAll(filters);
}

/** Indicateurs de la page Comptes (cartes de filtrage). */
async function getStats() {
  return userModel.getStats();
}

async function getUser(id) {
  return userModel.findById(id);
}

/** Création par un admin : mot de passe temporaire, à changer à la première connexion. */
async function createUser(actor, { full_name, email, role, can_import = false, temporary_password }) {
  assertImportDelegation(role, can_import);
  if (await userModel.findByEmail(email)) throw httpError(409, 'Cet email est déjà utilisé.');
  const password_hash = await hashPassword(temporary_password);

  return db.transaction(async (trx) => {
    const created = await userModel.create(
      { full_name, email, role, can_import, password_hash, must_change_password: true },
      trx
    );
    await audit.log(
      { userId: actor.id, action: 'user.create', resource: 'users', resourceId: created.id, details: { email, role, can_import } },
      trx
    );
    return created;
  });
}

/**
 * Modification par un admin (nom, rôle, délégation, statut). Règles :
 * - pas de désactivation ni de changement de rôle de son propre compte ;
 * - jamais sans admin actif (vérifié sous verrou) ;
 * - délégation de l'import réservée aux supervisors, retirée si le rôle change.
 * @returns le compte modifié, ou null s'il n'existe pas.
 */
async function updateUser(actor, id, changes) {
  const target = await userModel.findById(id);
  if (!target) return null;

  if (target.id === actor.id) {
    if (changes.is_active === false) throw httpError(409, 'Vous ne pouvez pas désactiver votre propre compte.');
    if (changes.role && changes.role !== target.role) throw httpError(409, 'Vous ne pouvez pas modifier votre propre rôle.');
  }

  const nextRole = changes.role ?? target.role;
  assertImportDelegation(nextRole, changes.can_import);
  const data = { ...changes };
  if (nextRole !== 'supervisor' && target.can_import) data.can_import = false;

  const losesAdmin =
    target.role === 'admin' && target.is_active && (nextRole !== 'admin' || changes.is_active === false);

  const updated = await db.transaction(async (trx) => {
    if (losesAdmin) {
      const activeAdmins = await userModel.lockActiveAdmins(trx);
      if (activeAdmins.filter((adminId) => adminId !== target.id).length === 0) {
        throw httpError(409, "Impossible : c'est le dernier administrateur actif.");
      }
    }
    const result = await userModel.update(id, data, trx);
    // Avant/après des seuls champs modifiés (rôle, délégation, statut, nom).
    const changed = Object.keys(data).filter((key) => target[key] !== data[key]);
    await audit.log(
      {
        userId: actor.id,
        action: 'user.update',
        resource: 'users',
        resourceId: id,
        details: {
          before: Object.fromEntries(changed.map((key) => [key, target[key]])),
          after: Object.fromEntries(changed.map((key) => [key, data[key]])),
        },
      },
      trx
    );
    return result;
  });

  invalidateUser(id);
  return updated;
}

/** Réinitialisation par un admin : nouveau mot de passe temporaire. */
async function resetPassword(actor, id, temporaryPassword) {
  if (!(await userModel.findById(id))) return null;
  const password_hash = await hashPassword(temporaryPassword);

  const updated = await db.transaction(async (trx) => {
    const result = await userModel.update(id, { password_hash, must_change_password: true }, trx);
    await audit.log({ userId: actor.id, action: 'user.password_reset', resource: 'users', resourceId: id }, trx);
    return result;
  });
  invalidateUser(id);
  return updated;
}

/** Mon profil : l'utilisateur modifie son propre nom (rien d'autre). */
async function updateProfile(user, { full_name }) {
  if (full_name === user.full_name) return user;

  const updated = await db.transaction(async (trx) => {
    const result = await userModel.update(user.id, { full_name }, trx);
    await audit.log(
      {
        userId: user.id,
        action: 'user.profile_update',
        resource: 'users',
        resourceId: user.id,
        details: { before: { full_name: user.full_name }, after: { full_name } },
      },
      trx
    );
    return result;
  });
  invalidateUser(user.id);
  return updated;
}

/** Changement par l'utilisateur lui-même : lève l'obligation de changer de mot de passe. */
async function changePassword(user, currentPassword, newPassword) {
  const hash = await userModel.findPasswordHash(user.id);
  if (!hash || !(await comparePassword(currentPassword, hash))) {
    throw httpError(400, 'Le mot de passe actuel est incorrect.');
  }

  const password_hash = await hashPassword(newPassword);

  const updated = await db.transaction(async (trx) => {
    const result = await userModel.update(user.id, { password_hash, must_change_password: false }, trx);
    await audit.log({ userId: user.id, action: 'user.password_change', resource: 'users', resourceId: user.id }, trx);
    return result;
  });
  invalidateUser(user.id);
  return updated;
}

module.exports = { listUsers, getStats, getUser, createUser, updateUser, resetPassword, updateProfile, changePassword };
