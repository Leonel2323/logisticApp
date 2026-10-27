// Facturation : mêmes valeurs que le serveur (backend/src/constants/billing.js). Libellés : billing.json.

export const NATURES = ['prestation', 'debours', 'caution'];

// Le compte suit la nature : prestation → 70x, débours → 47x, caution → 275 (imposé aussi en base).
export const ACCOUNT_PREFIX = { prestation: '70', debours: '47', caution: '275' };

export const NATURE_COLORS = {
  prestation: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  debours: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  caution: 'bg-violet-50 text-violet-800 ring-violet-600/20',
};

export const RECEIPT_TYPES = [
  'quittance_tresor',
  'recu_douane',
  'recu_port',
  'recu_terminal',
  'recu_armateur',
  'facture_tiers',
  'releve_bancaire',
];

export const THIRD_PARTY_KINDS = ['armateur', 'port', 'terminal', 'douane', 'tresor', 'banque', 'transporteur', 'autre'];

/** Comptes du plan comptable de la classe attendue par la nature, triés par numéro. */
export function accountsForNature(accounts, nature) {
  const prefix = ACCOUNT_PREFIX[nature];
  if (!Array.isArray(accounts) || !prefix) return [];
  return accounts
    .filter((account) => account.account_number.startsWith(prefix))
    .sort((a, b) => a.account_number.localeCompare(b.account_number));
}

/** NIU tel que le serveur l'enregistre : sans espaces, en majuscules. */
export const normalizeNiu = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();

export const isValidNiu = (value) => /^[A-Z0-9]{14}$/.test(normalizeNiu(value));

/** 1750 points de base → 17,5 %. */
export const bpToPercent = (bp) => Number(bp) / 100;

/**
 * Pourcentage saisi (« 17,5 » ou « 17.5 », deux décimales au plus, 0 à 100) → points de base entiers ;
 * null si la saisie est invalide. Calcul sur le texte : jamais d'arrondi de virgule flottante.
 */
export function parsePercentToBp(text) {
  const match = String(text ?? '').trim().match(/^(\d{1,3})(?:[.,](\d{1,2}))?$/);
  if (!match) return null;
  const bp = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return bp <= 10000 ? bp : null;
}

/** Taux appliqué en % : taux de base × (1 + centimes additionnels). */
export const effectiveRate = ({ base_rate_bp: baseRateBp, additional_pct: additionalPct }) =>
  (baseRateBp * (100 + additionalPct)) / 10_000;

/** Nombre entier saisi (espaces de milliers acceptés) dans les bornes, sinon null. */
export function parseWholeNumber(text, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  // \s couvre aussi les espaces insécables des milliers (fr-FR) : U+00A0 et U+202F.
  const compact = String(text ?? '').replace(/\s/g, '');
  if (!/^\d+$/.test(compact)) return null;
  const value = Number(compact);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}
