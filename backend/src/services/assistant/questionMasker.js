// Mise en jetons de la question avant tout envoi à Gemini : les entités connues de la base (clients, bookings,
// conteneurs, dossiers, factures, véhicules, chauffeurs) deviennent des jetons ; e-mails et téléphones saisis
// sont masqués. Un nom partiel qui désigne plusieurs clients n'est pas deviné : il est rendu comme ambiguïté,
// et la question n'est pas envoyée (l'utilisateur choisit le bon client).

const MASKS = {
  fr: { email: '‹e-mail›', phone: '‹téléphone›' },
  en: { email: '‹email›', phone: '‹phone›' },
};

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// Numéro camerounais à 9 chiffres (mobile 6…, fixe 2…), séparateurs permis. Suivi d'une unité monétaire,
// c'est un montant (« 200 000 000 FCFA ») : il reste en clair.
const CURRENCY = String.raw`\s*(?:F\s?CFA|XAF|FCFA|francs?(?:\s+CFA)?)(?![\p{L}])`;
const INTERNATIONAL_PHONE = new RegExp(String.raw`\+\d[\d\s.-]{7,}\d(?!${CURRENCY})`, 'gu');
const LOCAL_PHONE = new RegExp(String.raw`(?<![\p{L}\p{N}])[26](?:[\s.-]?\d){8}(?![\p{L}\p{N}])(?!${CURRENCY})`, 'giu');

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (text) => text.trim().split(/\s+/);
const normalize = (text) => words(text).join(' ').toLowerCase();

/** Fragments recherchés : chacun désigne une ou plusieurs entités. */
function fragmentsOf(mentions) {
  const byFragment = new Map();
  const add = (fragment, entity) => {
    const key = normalize(fragment);
    if (key.length < 4) return;
    const list = byFragment.get(key) || [];
    if (!list.some((known) => known.kind === entity.kind && known.id === entity.id)) list.push(entity);
    byFragment.set(key, list);
  };
  for (const client of mentions.clients) {
    const entity = { kind: 'CLIENT', id: client.id, label: client.name };
    add(client.name, entity);
    if (client.code) add(client.code, entity);
    // Début d'un nom long (« Minoterie de », « Minoterie de Bonabéri ») : chaque début de deux mots ou plus,
    // pour que le plus long tapé devienne le jeton et qu'aucune fin de nom réel ne parte en clair.
    const parts = words(client.name);
    for (let size = 2; size < parts.length; size += 1) add(parts.slice(0, size).join(' '), entity);
  }
  for (const row of mentions.bookings) add(row.booking_number, { kind: 'BOOKING', id: row.id, label: row.booking_number });
  for (const row of mentions.containers) add(row.container_number, { kind: 'CONTENEUR', id: row.id, label: row.container_number });
  for (const row of mentions.files) add(row.number, { kind: 'DOSSIER', id: row.id, label: row.number });
  for (const row of mentions.invoices) add(row.number, { kind: 'FACTURE', id: row.id, label: row.number });
  for (const row of mentions.vehicles) add(row.plate_number, { kind: 'VEHICULE', id: row.id, label: row.plate_number });
  for (const row of mentions.drivers) {
    const entity = { kind: 'CHAUFFEUR', id: row.id, label: `${row.first_name} ${row.last_name}` };
    add(`${row.first_name} ${row.last_name}`, entity);
    add(`${row.last_name} ${row.first_name}`, entity);
  }
  return [...byFragment.entries()].sort((a, b) => b[0].length - a[0].length);
}

/**
 * @param {string} question texte saisi
 * @param {{ clients: object[], bookings: object[], containers: object[], files: object[], invoices: object[],
 *   vehicles: object[], drivers: object[] }} mentions entités de la base citées dans la question (assistantModel)
 * @param {import('./tokenMap').TokenMap} tm table des jetons de la conversation
 * @param {'fr' | 'en'} lang
 * @returns {{ text: string, ambiguous: { fragment: string, candidates: { kind: string, id: number, label: string }[] }[] }}
 */
function maskQuestion(question, mentions, tm, lang) {
  const taken = [];
  const hits = [];
  for (const [fragment, entities] of fragmentsOf(mentions)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escape(fragment).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu');
    for (const match of question.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (taken.some(([from, to]) => start < to && end > from)) continue;
      taken.push([start, end]);
      hits.push({ start, end, typed: match[0], entities });
    }
  }
  hits.sort((a, b) => a.start - b.start);

  const ambiguous = [];
  let text = '';
  let last = 0;
  for (const hit of hits) {
    text += question.slice(last, hit.start);
    if (hit.entities.length === 1) {
      const [entity] = hit.entities;
      text += tm.entity(entity.kind, entity.id, entity.label);
    } else {
      ambiguous.push({ fragment: hit.typed, candidates: hit.entities });
      text += hit.typed;
    }
    last = hit.end;
  }
  text += question.slice(last);

  const masks = MASKS[lang] || MASKS.fr;
  text = text.replace(EMAIL, masks.email).replace(INTERNATIONAL_PHONE, masks.phone).replace(LOCAL_PHONE, masks.phone);
  return { text, ambiguous };
}

module.exports = { maskQuestion };
