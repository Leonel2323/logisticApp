const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const SALT_ROUNDS = 10;
const TOKEN_EXPIRES_IN = '7d';

async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// Hash d'un mot de passe que personne ne connaît, calculé une fois : un e-mail inconnu coûte le même
// travail bcrypt qu'un e-mail connu, le temps de réponse ne révèle donc pas quels comptes existent.
let decoyHash = null;
function decoy() {
  if (!decoyHash) decoyHash = bcrypt.hash(crypto.randomBytes(32).toString('hex'), SALT_ROUNDS);
  return decoyHash;
}

/** Vérifie le mot de passe ; sans hash (compte inconnu), fait le même travail puis refuse. */
async function verifyPasswordOrDecoy(password, hash) {
  if (hash) return bcrypt.compare(password, hash);
  await bcrypt.compare(password, await decoy());
  return false;
}

/**
 * Empreinte du mot de passe enregistré, portée par le jeton (`pv`) : un changement ou une réinitialisation
 * du mot de passe change le hash, donc l'empreinte, et les jetons émis avant sont refusés. HMAC avec le
 * secret des jetons : rien du hash n'est lisible dans un jeton.
 */
function passwordStamp(hash) {
  if (!hash) return null;
  return crypto.createHmac('sha256', String(env.jwtSecret)).update(hash).digest('base64url').slice(0, 16);
}

function generateToken(user) {
  const payload = { id: user.id, email: user.email, role: user.role };
  const stamp = passwordStamp(user.password_hash);
  if (stamp) payload.pv = stamp;
  return jwt.sign(payload, env.jwtSecret, { expiresIn: TOKEN_EXPIRES_IN });
}

function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

module.exports = { hashPassword, comparePassword, verifyPasswordOrDecoy, passwordStamp, generateToken, verifyToken };
