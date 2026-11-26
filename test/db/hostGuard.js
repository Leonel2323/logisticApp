// Contrôle de la base cible des tests : la base unique Supabase est la production, aucun script de test ne
// doit pouvoir l'atteindre. Deux barrières : l'adresse (avant toute connexion), puis l'identité réelle du
// serveur (après connexion : un tunnel local vers Supabase passerait la première).

/** La seule base que les scripts de test ont le droit de modifier. */
const TEST_DB = Object.freeze({ port: 5433, database: 'fortrans_test' });

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** host:port/base d'une adresse PostgreSQL (port 5432 par défaut), ou null si illisible. */
function targetOf(url) {
  return {
    host: url.hostname.toLowerCase(),
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };
}

/**
 * Vérifie l'adresse de la base de test, sans connexion.
 * @param {string|undefined} value TEST_DATABASE_URL
 * @param {{ productionUrl?: string }} [options] DATABASE_URL de backend/.env (la production)
 * @returns {{ ok: boolean, errors: string[], target?: { host: string, port: number, database: string } }}
 */
function checkTestDatabaseUrl(value, { productionUrl } = {}) {
  if (!value || !String(value).trim()) {
    return { ok: false, errors: ['TEST_DATABASE_URL est vide : renseignez-la dans test/.env.test.'] };
  }
  const url = parseUrl(String(value).trim());
  if (!url) return { ok: false, errors: ['TEST_DATABASE_URL est illisible (adresse attendue : postgres://…).'] };
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    return { ok: false, errors: ['TEST_DATABASE_URL doit être une adresse PostgreSQL (postgres://…).'] };
  }

  const target = targetOf(url);
  const errors = [];
  if (!LOCAL_HOSTS.has(target.host)) {
    errors.push(`Hôte « ${target.host} » refusé : seule une base locale (localhost, 127.0.0.1, ::1) est autorisée.`);
  }
  if (String(value).toLowerCase().includes('supabase')) {
    errors.push('Adresse Supabase refusée : la base Supabase est la production.');
  }
  if (target.port !== TEST_DB.port) {
    errors.push(`Port ${target.port} refusé : la base de test est sur le port ${TEST_DB.port} (5432 = PostgreSQL d'Odoo).`);
  }
  if (target.database !== TEST_DB.database) {
    errors.push(`Base « ${target.database || '(aucune)'} » refusée : seule « ${TEST_DB.database} » est autorisée.`);
  }

  const production = productionUrl ? parseUrl(productionUrl) : null;
  if (production) {
    const prod = targetOf(production);
    if (prod.host === target.host && prod.port === target.port && prod.database === target.database) {
      errors.push('La cible est la même base que DATABASE_URL de backend/.env (celle de l\'application) : refusé.');
    }
  }

  return { ok: errors.length === 0, errors, target };
}

/**
 * Vérifie l'identité du serveur réellement joint (résultat de SERVER_IDENTITY_SQL).
 * @param {{ db: string, port: number|null, version: number, supabase: boolean }} row
 * @param {{ database?: string }} [expected] base attendue (omise pour la base d'administration)
 */
function checkServerIdentity(row, { database } = {}) {
  const errors = [];
  if (row.supabase) errors.push('Le serveur joint est un serveur Supabase (rôles supabase_*) : refusé.');
  if (Number(row.port) !== TEST_DB.port) {
    errors.push(`Le serveur joint écoute sur le port ${row.port}, pas sur ${TEST_DB.port} : refusé.`);
  }
  if (database && row.db !== database) {
    errors.push(`Connecté à la base « ${row.db} » au lieu de « ${database} » : refusé.`);
  }
  return { ok: errors.length === 0, errors };
}

/** Requête d'identité du serveur (lecture seule). */
const SERVER_IDENTITY_SQL = `
  SELECT current_database() AS db,
         inet_server_port() AS port,
         current_setting('server_version_num')::int AS version,
         EXISTS (SELECT 1 FROM pg_roles WHERE rolname LIKE 'supabase%') AS supabase
`;

/** Description affichable de la cible, sans mot de passe. */
function describeTarget(value) {
  const url = parseUrl(value);
  if (!url) return '(adresse illisible)';
  const { host, port, database } = targetOf(url);
  const user = decodeURIComponent(url.username) || '(utilisateur par défaut)';
  return `${user}@${host}:${port}/${database}`;
}

module.exports = { TEST_DB, checkTestDatabaseUrl, checkServerIdentity, describeTarget, SERVER_IDENTITY_SQL };
