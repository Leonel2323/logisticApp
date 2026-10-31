// Projection en liste blanche d'une réponse de route vers ce que Gemini peut voir : seuls les champs déclarés
// passent, en clair (statuts, types) ou en jetons (entités, nombres, montants, dates). Un champ ajouté plus tard
// à une route n'est donc jamais envoyé tant que la spécification ne le nomme pas.
//
// Règles :
//   'clear'                       texte court ou booléen tel quel (un nombre en clair est retiré)
//   'N' | 'M' | 'D' | 'H' | 'X' | 'PCT'   valeur → jeton (voir tokenMap)
//   { entity, id, label }         entité lue sur l'objet courant (chemins à points) → jeton
//   { list: règle, from?, max? }  tableau, 10 éléments au plus
//   { map: règle, from? }         objet à clés d'énumération (par_statut…), valeurs selon la règle
//   { from, rule }                valeur prise à un autre chemin
//   { … }                         objet imbriqué

const { VALUE_KINDS } = require('./tokenMap');
const { ASSISTANT } = require('../../constants/assistant');

const KEY = /^[A-Za-z0-9_]{1,40}$/;
const CLEAR_MAX = 60;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const get = (object, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);

function scalar(value, rule, tm) {
  if (rule === 'clear') {
    if (value === null || typeof value === 'boolean') return value;
    return typeof value === 'string' ? value.slice(0, CLEAR_MAX) : undefined;
  }
  if (!VALUE_KINDS.includes(rule)) throw new Error(`Règle de projection inconnue : ${rule}`);
  if (value === undefined) return undefined;
  return tm.value(rule, value);
}

function apply(value, rule, parent, tm) {
  if (typeof rule === 'string') return scalar(value, rule, tm);
  if (!isObject(rule)) throw new Error('Règle de projection invalide.');
  if (rule.entity) return tm.entity(rule.entity, get(parent, rule.id), get(parent, rule.label));
  if (rule.list) {
    if (!Array.isArray(value)) return value === null ? null : undefined;
    return value.slice(0, rule.max ?? ASSISTANT.LIST_MAX).map((item) => apply(item, rule.list, item, tm));
  }
  if (rule.map) {
    if (!isObject(value)) return value === null ? null : undefined;
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (!KEY.test(key)) continue;
      const projected = apply(item, rule.map, value, tm);
      if (projected !== undefined) out[key] = projected;
    }
    return out;
  }
  if (!isObject(value)) return value === null ? null : undefined;
  const out = {};
  for (const [key, inner] of Object.entries(rule)) {
    const source = isObject(inner) && inner.from !== undefined ? get(value, inner.from) : value[key];
    const effective = isObject(inner) && inner.rule !== undefined ? inner.rule : inner;
    const projected = apply(source, effective, value, tm);
    if (projected !== undefined) out[key] = projected;
  }
  return out;
}

/**
 * @param {object} data réponse de la route (champ data)
 * @param {object} spec spécification de projection
 * @param {import('./tokenMap').TokenMap} tm table des jetons de la conversation
 */
function project(data, spec, tm) {
  return apply(data, spec, data, tm);
}

module.exports = { project };
