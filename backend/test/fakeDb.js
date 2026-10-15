// Faux client Knex pour les tests de modèles : le vrai compilateur PostgreSQL de Knex
// (le SQL vérifié est celui qui partirait en base, transactions comprises), mais aucune
// connexion. Chaque requête est enregistrée ; sa réponse vient de la première règle dont
// le motif correspond, sinon aucune ligne.
//
//   jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());
//   db.fake.when(/from "vehicles"/, [{ id: 1 }]);          // lignes renvoyées
//   db.fake.when(/insert into/, () => { throw pgError('23505') }, { once: true });
//   db.fake.sql()                                          // SQL exécuté, dans l'ordre
const knex = require('knex');

/** Erreur telle que node-pg la lève (code SQLSTATE, contrainte en cause). */
function pgError(code, constraint) {
  const err = new Error(`erreur PostgreSQL ${code}`);
  err.code = code;
  if (constraint) err.constraint = constraint;
  return err;
}

function createFakeDb() {
  const db = knex({ client: 'pg' });
  const queries = [];
  let rules = [];

  function reply(entry) {
    const index = rules.findIndex((rule) => rule.pattern.test(entry.sql));
    if (index === -1) return [];
    const rule = rules[index];
    if (rule.once) rules.splice(index, 1);
    return typeof rule.reply === 'function' ? rule.reply(entry) : rule.reply;
  }

  const connection = {
    __knexUid: 'fake-connection',
    query(config, callback) {
      const sql = typeof config === 'string' ? config : config.text;
      const entry = { sql, bindings: typeof config === 'string' ? [] : config.values ?? [] };
      queries.push(entry);
      // PostgreSQL annonce la commande principale : « WITH … SELECT » répond SELECT.
      const first = sql.trim().split(/[\s;]+/)[0].toUpperCase();
      const command = first === 'WITH' ? 'SELECT' : first;
      setImmediate(() => {
        try {
          const rows = reply(entry);
          callback(null, { rows, rowCount: rows.length, command });
        } catch (err) {
          callback(err);
        }
      });
    },
  };
  db.client.acquireConnection = async () => connection;
  db.client.releaseConnection = async () => {};

  db.fake = {
    queries,
    when(pattern, rows, { once = false } = {}) {
      rules.push({ pattern, reply: rows, once });
      return db.fake;
    },
    reset() {
      queries.length = 0;
      rules = [];
    },
    sql: () => queries.map((query) => query.sql),
    /** Requêtes dont le SQL correspond au motif. */
    find: (pattern) => queries.filter((query) => pattern.test(query.sql)),
  };
  return db;
}

module.exports = { createFakeDb, pgError };
