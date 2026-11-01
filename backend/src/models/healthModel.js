const db = require('../config/db');

// Délai court : un contrôle de santé qui attend la base aussi longtemps qu'une requête ne dit rien d'utile.
const PING_TIMEOUT_MS = 3000;

/** La base répond-elle ? Rejette si elle est injoignable ou trop lente. */
async function pingDatabase() {
  await db.raw('select 1 as ok').timeout(PING_TIMEOUT_MS);
  return true;
}

module.exports = { pingDatabase, PING_TIMEOUT_MS };
