const db = require('../config/db');
const userModel = require('../models/userModel');
const { hashPassword, comparePassword, generateToken } = require('./authService');
const { invalidateUser } = require('./currentUserService');
const audit = require('./auditService');
const { DEFAULT_LANGUAGE } = require('../constants/languages');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function assertImportDelegation(role, canImport) {
  if (canImport === true && role !== 'supervisor') {
    throw httpError(400, "La délégation de l'import Excel est réservée aux supervisors.");
  }
}

const EMAIL_TAKEN = 'Cet email est déjà utilisé.';
const UNIQUE_VIOLATION = '23505';

/** L'adresse sert d'identifiant de connexion : une seule par compte (sans tenir compte de la casse). */
async function assertEmailAvailable(email, ownerId) {
  const existing = await userModel.findByEmail(email);
  if (existing && existing.id !== ownerId) throw httpError(409, EMAIL_TAKEN);
}

/** Deux changements simultanés vers la même adresse : l'index unique tranche, la réponse reste un 409. */
function mapUniqueViolation(err) {
  if (err?.code === UNIQUE_VIOLATION) throw httpError(409, EMAIL_TAKEN);
  throw err;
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
async function createUser(actor, { full_name, email, role, can_import = false, language = DEFAULT_LANGUAGE, temporary_password }) {
  assertImportDelegation(role, can_import);
  await assertEmailAvailable(email, null);
  const password_hash = await hashPassword(temporary_password);

  return db.transaction(async (trx) => {
    const created = await userModel.create(
      { full_name, email, role, can_import, language, password_hash, must_change_password: true },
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
 * Modification par un admin (nom, adresse e-mail, rôle, délégation, statut). Règles :
 * - l'adresse e-mail doit rester unique ; l'ancienne et la nouvelle figurent au journal ;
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
  if (data.email !== undefined) {
    if (data.email === target.email) delete data.email;
    else await assertEmailAvailable(data.email, target.id);
  }
  if (Object.keys(data).length === 0) return target;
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
    // Avant/après des seuls champs modifiés (rôle, délégation, statut, nom, adresse e-mail).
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
  }).catch(mapUniqueViolation);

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

/** Champs de son propre profil : le nom et la langue (l'adresse e-mail a sa propre règle), rien d'autre. */
const PROFILE_FIELDS = ['full_name', 'language'];

/**
 * Mon profil : l'utilisateur modifie son propre nom, sa langue et son adresse e-mail. Rien n'est écrit si
 * rien ne change. L'adresse est son identifiant de connexion : il doit redonner son mot de passe actuel
 * (un jeton volé ne suffit pas à prendre le compte), puis l'adresse doit être libre.
 */
async function updateProfile(user, input) {
  const changes = {};
  PROFILE_FIELDS.forEach((field) => {
    if (input[field] !== undefined && input[field] !== user[field]) changes[field] = input[field];
  });
  if (input.email !== undefined && String(input.email).toLowerCase() !== String(user.email).toLowerCase()) {
    const hash = await userModel.findPasswordHash(user.id);
    if (!input.current_password || !hash || !(await comparePassword(input.current_password, hash))) {
      throw httpError(400, 'Le mot de passe actuel est incorrect.');
    }
    await assertEmailAvailable(input.email, user.id);
    changes.email = input.email;
  }
  if (Object.keys(changes).length === 0) return user;

  const before = Object.fromEntries(Object.keys(changes).map((field) => [field, user[field]]));
  const updated = await db.transaction(async (trx) => {
    const result = await userModel.update(user.id, changes, trx);
    await audit.log(
      {
        userId: user.id,
        action: 'user.profile_update',
        resource: 'users',
        resourceId: user.id,
        details: { before, after: changes },
      },
      trx
    );
    return result;
  }).catch(mapUniqueViolation);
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
  // Le nouveau hash change l'empreinte des jetons : les autres sessions tombent, celle-ci reçoit un jeton à jour.
  return { user: updated, token: generateToken({ ...updated, id: user.id, password_hash }) };
}

module.exports = { listUsers, getStats, getUser, createUser, updateUser, resetPassword, updateProfile, changePassword };
