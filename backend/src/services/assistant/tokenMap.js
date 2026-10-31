// Valeurs opaques de l'assistant : Gemini (offre gratuite) ne reçoit jamais une donnée réelle, seulement des
// jetons ([CLIENT_1], [M1]) et des statuts. La table des jetons reste côté serveur (sauvegardée avec la
// conversation) ; Express remet les vraies valeurs, formatées, dans la réponse affichée.

const TIME_ZONE = 'Africa/Douala';
const LOCALES = { fr: 'fr-FR', en: 'en-GB' };

// Valeurs : nombre, montant FCFA, date, date-heure, décimal, pourcentage.
const VALUE_KINDS = ['N', 'M', 'D', 'H', 'X', 'PCT'];
const NUMERIC_KINDS = ['N', 'M', 'X', 'PCT'];
// Entités : page de la fiche quand on la connaît (lien dans la réponse).
const ENTITY_PAGES = {
  CLIENT: '/clients/',
  BOOKING: '/bookings/',
  CONTENEUR: '/containers/',
  DOSSIER: '/facturation/dossiers/',
  FACTURE: '/facturation/factures/',
  CHAUFFEUR: '/drivers/',
  VEHICULE: '/vehicles/',
  TIERS: null,
  SOCIETE: null,
  BON: null,
};

const TOKEN_PATTERN = /\[[A-Z]+_?\d+\]/g;
// Un montant rendu porte déjà « FCFA » : l'unité que le modèle écrit après le jeton est retirée.
const CURRENCY_AFTER = /\s*(?:F\s?CFA|XAF|francs?\s+CFA)\b/iy;

function formatEntry(entry, lang) {
  const locale = LOCALES[lang] || LOCALES.fr;
  const { kind, value } = entry;
  if (kind === 'N') return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(value));
  if (kind === 'M') return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(value))} FCFA`;
  if (kind === 'X') return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Number(value));
  if (kind === 'PCT') {
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number(value));
    return lang === 'en' ? `${number}%` : `${number} %`;
  }
  const dateOptions = { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' };
  if (kind === 'D') {
    // Journée AAAA-MM-JJ : midi UTC tombe le même jour à Douala (UTC+1).
    const day = String(value).length === 10 ? `${value}T12:00:00Z` : value;
    return new Date(day).toLocaleDateString(locale, dateOptions);
  }
  if (kind === 'H') {
    const at = new Date(value);
    const date = at.toLocaleDateString(locale, dateOptions);
    const time = at.toLocaleTimeString(locale, { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
    return lang === 'en' ? `${date} at ${time}` : `${date} à ${time}`;
  }
  return entry.label;
}

class TokenMap {
  /** @param {{ entries?: object, counters?: object }} [state] table sauvegardée d'une conversation */
  constructor(state = {}) {
    this.entries = { ...(state.entries || {}) };
    this.counters = { ...(state.counters || {}) };
    this.index = new Map();
    for (const [token, entry] of Object.entries(this.entries)) this.index.set(TokenMap.keyOf(entry), token);
  }

  static keyOf(entry) {
    return entry.kind in ENTITY_PAGES ? `${entry.kind}|${entry.id ?? ''}|${entry.label}` : `${entry.kind}|${entry.value}`;
  }

  add(entry) {
    const key = TokenMap.keyOf(entry);
    const known = this.index.get(key);
    if (known) return known;
    const n = (this.counters[entry.kind] || 0) + 1;
    this.counters[entry.kind] = n;
    const token = VALUE_KINDS.includes(entry.kind) ? `[${entry.kind}${n}]` : `[${entry.kind}_${n}]`;
    this.entries[token] = entry;
    this.index.set(key, token);
    return token;
  }

  /** Entité (client, booking…) : même entité, même jeton. Sans id ni libellé : null. */
  entity(kind, id, label) {
    if (!(kind in ENTITY_PAGES)) throw new Error(`Type d'entité inconnu : ${kind}`);
    if (id == null && (label == null || label === '')) return null;
    return this.add({ kind, id: id ?? null, label: String(label ?? id) });
  }

  /** Valeur (nombre, montant, date…) ; null reste null (« aucune »). */
  value(kind, raw) {
    if (!VALUE_KINDS.includes(kind)) throw new Error(`Type de valeur inconnu : ${kind}`);
    if (raw == null) return null;
    if (NUMERIC_KINDS.includes(kind) && !Number.isFinite(Number(raw))) throw new Error(`Valeur non numérique pour ${kind}`);
    return this.add({ kind, value: NUMERIC_KINDS.includes(kind) ? Number(raw) : String(raw) });
  }

  has(token) {
    return Object.hasOwn(this.entries, token);
  }

  idOf(token, kind) {
    const entry = this.entries[token];
    return entry && entry.kind === kind && entry.id != null ? entry.id : undefined;
  }

  /**
   * Texte à jetons → morceaux affichables : texte simple et valeurs réelles (lien vers la fiche si connue).
   * @returns {{ type: 'text' | 'value', text: string, href?: string }[]}
   */
  render(text, lang) {
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(TOKEN_PATTERN)) {
      const entry = this.entries[match[0]];
      if (!entry) continue;
      if (match.index > last) parts.push({ type: 'text', text: text.slice(last, match.index) });
      const part = { type: 'value', text: formatEntry(entry, lang) };
      const page = ENTITY_PAGES[entry.kind];
      if (page && entry.id != null) part.href = `${page}${entry.id}`;
      parts.push(part);
      last = match.index + match[0].length;
      if (entry.kind === 'M') {
        CURRENCY_AFTER.lastIndex = last;
        if (CURRENCY_AFTER.test(text)) last = CURRENCY_AFTER.lastIndex;
      }
    }
    if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
    return parts;
  }

  toJSON() {
    return { entries: this.entries, counters: this.counters };
  }
}

/** Valeur réelle formatée hors conversation (questions rapides, qui n'utilisent pas le modèle). */
const formatValue = (kind, value, lang) => formatEntry({ kind, value }, lang);

module.exports = { TokenMap, TOKEN_PATTERN, VALUE_KINDS, ENTITY_PAGES, formatValue };
