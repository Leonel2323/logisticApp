const db = require('../config/db');

const TABLE = 'users';

// Colonnes renvoyées hors authentification : jamais password_hash.
const PUBLIC_COLUMNS = ['id', 'email', 'full_name', 'role', 'created_at', 'updated_at'];

async function findAll() {
  return db(TABLE).select(PUBLIC_COLUMNS);
}

async function findById(id) {
  return db(TABLE).select(PUBLIC_COLUMNS).where({ id }).first();
}

// Seule lecture du hash : la vérification du mot de passe au login.
async function findByEmail(email) {
  return db(TABLE).where({ email }).first();
}

async function create(data) {
  const [user] = await db(TABLE).insert(data).returning('*');
  return user;
}

async function update(id, data) {
  const [user] = await db(TABLE).where({ id }).update(data).returning(PUBLIC_COLUMNS);
  return user;
}

async function remove(id) {
  return db(TABLE).where({ id }).del();
}

module.exports = { findAll, findById, findByEmail, create, update, remove };
