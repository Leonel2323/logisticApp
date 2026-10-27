// Facturation : valeurs alignées sur les contraintes CHECK des migrations 20261031000001_billing_foundations
// et 20261101000001_billing_files (vérifié par les tests de ces migrations, db/__tests__).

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

// Dossier DEB : ouvert → facture (lot 3) · annule. La situation de paiement n'est pas un statut : elle est calculée.
const FILE_STATUSES = Object.freeze(['ouvert', 'facture', 'annule']);

// Mode de paiement d'un débours ou d'une caution : information seule, rien n'est écrit dans la caisse
// (décision du 2026-10-27 : la sortie de caisse reste saisie par un responsable dans la Caisse).
const PAID_FROM = Object.freeze(['caisse', 'banque']);

// Bornes d'une ligne : 9 999 unités, 1 000 milliards de francs par montant, produit quantité × prix compris
// (tout total reste un entier sûr en JavaScript).
const LINE_QUANTITY_MAX = 9999;
const AMOUNT_MAX = 1_000_000_000_000;

module.exports = {
  NATURES,
  ACCOUNT_PREFIX_BY_NATURE,
  RECEIPT_TYPES,
  THIRD_PARTY_KINDS,
  DOCUMENT_KINDS,
  SETTING_KEYS,
  FILE_STATUSES,
  PAID_FROM,
  LINE_QUANTITY_MAX,
  AMOUNT_MAX,
};
