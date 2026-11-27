// Taille du pool de connexions Knex, réglable par DB_POOL_MAX (base unique partagée par le poste
// et Render : le pooler Supabase en mode session a un nombre de connexions limité).

const DEFAULT_POOL_MAX = 10;
const MAX_ALLOWED = 50;

/** Vrai si la valeur est un entier de 1 à 50 (espaces autour tolérés). */
function isValidPoolMax(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return false;
  const number = Number(text);
  return number >= 1 && number <= MAX_ALLOWED;
}

/** Taille du pool : DB_POOL_MAX s'il est valide, sinon la taille historique (10). */
function poolMax(value) {
  return isValidPoolMax(value) ? Number(String(value).trim()) : DEFAULT_POOL_MAX;
}

module.exports = { poolMax, isValidPoolMax, DEFAULT_POOL_MAX, MAX_ALLOWED };
