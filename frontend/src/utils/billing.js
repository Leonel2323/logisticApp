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

// ─── Dossiers DEB ───────────────────────────────────────────────────────────────

// Pages des dossiers : liste, fiche (/:id), création (/nouveau) et modification (/:id/modifier).
export const FILES_PATH = '/facturation/dossiers';

// Statuts d'un dossier : ouvert → facture (avec sa facture principale) · annule. La situation de paiement est calculée, jamais saisie.
export const FILE_STATUSES = ['ouvert', 'facture', 'annule'];

export const FILE_STATUS_COLORS = {
  ouvert: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  facture: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  annule: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

export const INVOICES_PATH = '/facturation/factures';

// Facture : principale ou complément de débours ; émise, puis éventuellement annulée (numéro conservé).
export const INVOICE_KINDS = ['principale', 'complement_debours'];
export const INVOICE_STATUSES = ['emise', 'annulee'];

export const INVOICE_STATUS_COLORS = {
  emise: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  annulee: 'bg-red-50 text-red-800 ring-red-600/20',
};

// Encaissements d'un dossier : provision (acompte), règlement (paie une facture), remboursement (argent rendu).
export const RECEIPT_KINDS = ['provision', 'reglement', 'remboursement'];
export const PAYMENT_METHODS = ['especes', 'virement', 'cheque', 'mobile_money'];

// Situation de paiement d'un dossier facturé : calculée par le serveur, jamais saisie. Une couleur ne dit jamais
// seule la situation : le libellé est toujours écrit.
export const PAYMENT_STATUSES = ['a_regler', 'partiel', 'solde', 'a_rembourser'];
export const PAYMENT_STATUS_COLORS = {
  a_regler: 'bg-amber-50 text-amber-900 ring-amber-600/30',
  partiel: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  solde: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  a_rembourser: 'bg-red-50 text-red-800 ring-red-600/20',
};

// Mode de paiement d'un débours : information seule, rien n'est écrit dans la caisse.
export const PAID_FROM = ['caisse', 'banque'];

// Plafond d'un montant (serveur : constants/billing.js), produit quantité × prix compris.
export const AMOUNT_MAX = 1_000_000_000_000;

const WHOLE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** Francs CFA entiers (« 12 817 093 FCFA »), l'unité liée au nombre par une espace insécable ; null si inconnu. */
export function formatAmount(value) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return null;
  return `${WHOLE.format(Number(value))}\u00a0FCFA`;
}

/** Montant saisi (espaces de milliers acceptés) : francs entiers de 0 au plafond, sinon null. */
export const parseAmount = (text) => parseWholeNumber(text, { min: 0, max: AMOUNT_MAX });

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

/** Même règle que le serveur (billingMath.isJustified) : prestation, ou montant réel + type et référence de pièce. */
export function isJustified(line) {
  if (line.nature === 'prestation') return line.actual_amount != null;
  return line.actual_amount != null && hasText(line.receipt_type) && hasText(line.receipt_ref);
}

/** Écart réel − prévu d'une ligne justifiée qui a un prévu ; null sinon. */
export function lineVariance(line) {
  if (line.estimated_amount == null || !isJustified(line)) return null;
  return Number(line.actual_amount) - Number(line.estimated_amount);
}

/** Identifiants gardés en texte (« 5,12 ») : un brouillon n'accepte que des valeurs simples. */
export const idsToText = (ids) => (Array.isArray(ids) ? ids.join(',') : '');

export function idsFromText(text) {
  const ids = String(text ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => /^\d+$/.test(part))
    .map(Number)
    .filter((id) => id > 0);
  return [...new Set(ids)];
}
