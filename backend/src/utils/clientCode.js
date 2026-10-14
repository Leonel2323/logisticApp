// Règle unique des codes client CLI000N, partagée par clientModel (génération
// en base) et l'import Excel (compteur en mémoire, qui fonctionne aussi en
// aperçu sans écriture).
//
// Seuls les codes CLI + 1 à 9 chiffres comptent pour le prochain numéro : un
// code saisi démesuré (CLI9999…9) ne doit ni faire déborder la colonne
// (20 caractères) ni dépasser la précision d'un Number.
const CLIENT_CODE_PREFIX = 'CLI';
const CLIENT_CODE_DIGITS = 4;
const CLIENT_CODE_MAX_DIGITS = 9;

// Même motif, en JS et pour l'opérateur ~ de PostgreSQL.
const CLIENT_CODE_PATTERN = `^${CLIENT_CODE_PREFIX}[0-9]{1,${CLIENT_CODE_MAX_DIGITS}}$`;
const CLIENT_CODE_REGEX = new RegExp(CLIENT_CODE_PATTERN);

/** Numéro d'un code CLI000N, ou null pour un code hors format. */
function parseClientCodeNumber(code) {
  if (typeof code !== 'string' || !CLIENT_CODE_REGEX.test(code)) return null;
  return Number(code.slice(CLIENT_CODE_PREFIX.length));
}

/** 52 → "CLI0052" ; au-delà de 9999, le numéro s'allonge ("CLI10000"). */
function formatClientCode(number) {
  return `${CLIENT_CODE_PREFIX}${String(number).padStart(CLIENT_CODE_DIGITS, '0')}`;
}

/** Code suivant le plus grand numéro parmi `codes` ; CLI0001 si aucun. */
function nextClientCode(codes) {
  const max = codes.reduce((acc, code) => Math.max(acc, parseClientCodeNumber(code) ?? 0), 0);
  return formatClientCode(max + 1);
}

module.exports = {
  CLIENT_CODE_PREFIX,
  CLIENT_CODE_PATTERN,
  parseClientCodeNumber,
  formatClientCode,
  nextClientCode,
};
