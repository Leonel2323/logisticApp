// Facturation : valeurs alignées sur les contraintes CHECK de la migration
// 20261031000001_billing_foundations (vérifié par constants/__tests__/billing.test.js).

// Nature d'une ligne : prestation (TVA), débours (sans TVA, justifié), caution (sans TVA, récupérable).
const NATURES = Object.freeze(['prestation', 'debours', 'caution']);

// Le compte suit la nature : imposé en base (billing_items_account_check).
const ACCOUNT_PREFIX_BY_NATURE = Object.freeze({ prestation: '70', debours: '47', caution: '275' });

// Types de pièce justificative. Une prestation n'en a pas : c'est SOBRO qui la facture.
const RECEIPT_TYPES = Object.freeze([
  'quittance_tresor',
  'recu_douane',
  'recu_port',
  'recu_terminal',
  'recu_armateur',
  'facture_tiers',
  'releve_bancaire',
]);

// Catégories de tiers payés pour le compte des clients.
const THIRD_PARTY_KINDS = Object.freeze([
  'armateur',
  'port',
  'terminal',
  'douane',
  'tresor',
  'banque',
  'transporteur',
  'autre',
]);

// Compteurs annuels sans trou : DEB à l'ouverture d'un dossier, FAC à l'émission d'une facture.
const DOCUMENT_KINDS = Object.freeze(['DEB', 'FAC']);

// Paramètres versionnés (app_settings) : chaque modification ajoute une version datée.
const SETTING_KEYS = Object.freeze(['vat', 'alert_thresholds', 'legal_identity', 'billing_start_date']);

module.exports = {
  NATURES,
  ACCOUNT_PREFIX_BY_NATURE,
  RECEIPT_TYPES,
  THIRD_PARTY_KINDS,
  DOCUMENT_KINDS,
  SETTING_KEYS,
};
