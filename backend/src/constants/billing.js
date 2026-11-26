// Facturation : valeurs alignées sur les contraintes CHECK des migrations 20261031000001_billing_foundations
// et 20261101000001_billing_files (vérifié par les tests de ces migrations, db/__tests__).

// Nature d'une ligne : prestation (TVA), débours (sans TVA, justifié), caution (sans TVA, récupérable).
const NATURES = Object.freeze(['prestation', 'debours', 'caution']);

// Le compte suit la nature : imposé en base (billing_items_account_check).
const ACCOUNT_PREFIX_BY_NATURE = Object.freeze({ prestation: '70', debours: '47', caution: '275' });

// Types de pièce justificative. Une prestation n'en a pas : c'est FORTRANS qui la facture.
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

// Compteurs annuels sans trou : DEB à l'ouverture d'un dossier, FAC à l'émission d'une facture, SPC à
// l'émission d'un spécimen (avant la date de démarrage : la série FAC ne contient que de vraies factures).
const DOCUMENT_KINDS = Object.freeze(['DEB', 'FAC', 'SPC']);

// Paramètres versionnés (app_settings) : chaque modification ajoute une version datée.
const SETTING_KEYS = Object.freeze(['vat', 'alert_thresholds', 'legal_identity', 'billing_start_date']);

// Dossier DEB : ouvert → facture (avec sa facture principale ; retour à ouvert si elle est annulée) · annule.
// La situation de paiement n'est pas un statut : elle est calculée.
const FILE_STATUSES = Object.freeze(['ouvert', 'facture', 'annule']);

// Facture : principale (le dossier, toutes ses lignes) ou complément de débours (arrivés après, sans TVA) ;
// émise puis, éventuellement, annulée avec un motif (numéro conservé).
const INVOICE_KINDS = Object.freeze(['principale', 'complement_debours']);
const INVOICE_STATUSES = Object.freeze(['emise', 'annulee']);

// Mode de paiement d'un débours ou d'une caution : information seule, rien n'est écrit dans la caisse
// (décision du 2026-10-27 : la sortie de caisse reste saisie par un responsable dans la Caisse).
const PAID_FROM = Object.freeze(['caisse', 'banque']);

// Encaissement d'un dossier : provision (acompte, déduit du net à payer), règlement (paie une facture),
// remboursement (argent rendu au client). Alignés sur client_receipts_kind_check (migration du lot 4).
const RECEIPT_KINDS = Object.freeze(['provision', 'reglement', 'remboursement']);
const PAYMENT_METHODS = Object.freeze(['especes', 'virement', 'cheque', 'mobile_money']);

// Situation de paiement d'un dossier facturé : calculée, jamais stockée.
const PAYMENT_STATUSES = Object.freeze(['a_regler', 'partiel', 'solde', 'a_rembourser']);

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
  INVOICE_KINDS,
  INVOICE_STATUSES,
  PAID_FROM,
  RECEIPT_KINDS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  LINE_QUANTITY_MAX,
  AMOUNT_MAX,
};
