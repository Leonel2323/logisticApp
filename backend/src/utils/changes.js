// Écart entre deux états d'un enregistrement, pour le journal d'audit : il porte l'ancienne et la
// nouvelle valeur de chaque champ suivi (notification « modifié par un autre compte »).

/** Valeur comparable et sérialisable : instant en ISO, nombre en texte, vide → null. */
function comparable(value) {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number') return String(value);
  // Numeric PostgreSQL (« 15000.00 ») et nombre JS (15000) : même valeur.
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) && value.includes('.')) return String(Number(value));
  return value;
}

/**
 * Champs suivis dont la valeur a changé : { champ: { from, to } }. Ligne absente : rien.
 * @param {object|null} before
 * @param {object|null} after
 * @param {string[]} fields
 */
function diffRows(before, after, fields) {
  if (!before || !after) return {};
  const changes = {};
  fields.forEach((field) => {
    const from = comparable(before[field]);
    const to = comparable(after[field]);
    if (String(from) !== String(to)) changes[field] = { from, to };
  });
  return changes;
}

/**
 * Ce que le journal garde d'une modification pour prévenir l'auteur de l'enregistrement : son
 * libellé, son auteur et l'écart des champs suivis. Sans relevé (enregistrement introuvable) :
 * le libellé seul.
 * @param {{ before: object|null, after: object|null }|null} snapshots
 * @param {string[]} fields
 * @param {string|null} label - ce qui nomme l'enregistrement (numéro, plaque, nom).
 */
function changeTrail(snapshots, fields, label) {
  if (!snapshots?.before) return { label };
  return { label, created_by: snapshots.before.created_by ?? null, diff: diffRows(snapshots.before, snapshots.after, fields) };
}

module.exports = { diffRows, changeTrail };
