// Règles d'une ligne de dossier, vérifiées avant l'écriture avec des messages clairs ; la base les impose aussi
// (contraintes billing_file_lines_*, trigger billing_file_lines_check).
//
// La nature et le libellé viennent du catalogue, jamais de la saisie : même libellé = même nature, quel que
// soit le tiers (homogénéité). Prestation : quantité × prix unitaire, sans tiers ni pièce. Débours et caution :
// une ligne = une pièce, chez un tiers de la liste, d'un type accepté par le libellé.
const { AMOUNT_MAX } = require('../constants/billing');
const { toAmount } = require('./billingMath');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const RECEIPT_TYPE_LABELS = Object.freeze({
  quittance_tresor: 'quittance du Trésor',
  recu_douane: 'reçu de la douane',
  recu_port: 'reçu du port',
  recu_terminal: 'reçu du terminal',
  recu_armateur: 'reçu de l’armateur',
  facture_tiers: 'facture du tiers',
  releve_bancaire: 'relevé bancaire',
});

const OUTLAY_ONLY = ['third_party_id', 'receipt_type', 'receipt_ref', 'receipt_date', 'paid_from', 'recovered_at'];

const amountOrNull = (value) => (value == null ? null : toAmount(value));
const textOrNull = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** « quittance du Trésor » ; « reçu du port ou facture du tiers ». */
function receiptList(types) {
  const labels = types.map((type) => RECEIPT_TYPE_LABELS[type] ?? type);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} ou ${labels[labels.length - 1]}` : labels[0];
}

function buildService(item, input, merged, isNew) {
  if (OUTLAY_ONLY.some((field) => input[field] != null)) {
    throw httpError(400, 'Une prestation n’a ni tiers, ni pièce, ni mode de paiement : c’est FORTRANS qui la facture.');
  }
  if (input.actual_amount !== undefined) {
    throw httpError(400, 'Le montant d’une prestation est calculé : quantité × prix unitaire.');
  }
  const quantity = merged.quantity ?? 1;
  const unitPrice = amountOrNull(merged.unit_price ?? (isNew ? item.default_price : null));
  if (unitPrice === null) throw httpError(400, 'Le prix unitaire de la prestation est requis.');
  const actual = quantity * unitPrice;
  if (!Number.isSafeInteger(actual) || actual > AMOUNT_MAX) {
    throw httpError(400, 'Le montant de la ligne dépasse 1 000 milliards de FCFA.');
  }
  return {
    quantity,
    unit_price: unitPrice,
    actual_amount: actual,
    third_party_id: null,
    receipt_type: null,
    receipt_ref: null,
    receipt_date: null,
    paid_from: null,
    recovered_at: null,
  };
}

function buildOutlay(item, input, merged, { current, thirdParty }) {
  if ((input.quantity != null && input.quantity !== 1) || input.unit_price != null) {
    throw httpError(400, 'Un débours ou une caution correspond à une seule pièce : ni quantité ni prix unitaire.');
  }
  const thirdPartyId = merged.third_party_id ?? null;
  if (thirdPartyId === null) throw httpError(400, 'Un débours ou une caution exige le tiers payé.');
  const newChoice = !current || Number(current.third_party_id) !== Number(thirdPartyId);
  if (newChoice && thirdParty && !thirdParty.active) {
    throw httpError(400, `Le tiers « ${thirdParty.name} » est désactivé : choisissez-en un autre.`);
  }

  const actual = amountOrNull(merged.actual_amount);
  const receiptType = merged.receipt_type ?? null;
  const receiptRef = textOrNull(merged.receipt_ref);
  const receiptDate = merged.receipt_date ?? null;
  if ((receiptType === null) !== (receiptRef === null)) {
    throw httpError(400, 'Le type et la référence de la pièce vont ensemble.');
  }
  if (receiptType !== null && !item.allowed_receipt_types.includes(receiptType)) {
    throw httpError(400, `Pièce non acceptée pour « ${item.label} » : ${receiptList(item.allowed_receipt_types)} attendue.`);
  }
  if (receiptType !== null && actual === null) throw httpError(400, 'Saisissez le montant réel de la pièce.');
  if (receiptDate !== null && receiptRef === null) throw httpError(400, 'La date de la pièce va avec sa référence.');

  const recoveredAt = merged.recovered_at ?? null;
  if (recoveredAt !== null && (item.nature !== 'caution' || actual === null)) {
    throw httpError(400, 'Seule une caution payée se récupère.');
  }
  return {
    quantity: 1,
    unit_price: null,
    actual_amount: actual,
    third_party_id: Number(thirdPartyId),
    receipt_type: receiptType,
    receipt_ref: receiptRef,
    receipt_date: receiptDate,
    paid_from: merged.paid_from ?? null,
    recovered_at: recoveredAt,
  };
}

/**
 * Ligne complète à écrire, à partir du libellé du catalogue, de la saisie et, pour une modification, de la
 * ligne actuelle (la saisie ne contient alors que les champs changés).
 * @param {{ item: object, input: object, current?: object, thirdParty?: { name: string, active: boolean } }} args
 * @returns colonnes de la ligne (sans item_id pour une modification : le libellé ne change pas)
 */
function buildLine({ item, input, current, thirdParty }) {
  const isNew = !current;
  if (isNew && !item.active) {
    throw httpError(400, `Le libellé « ${item.label} » est désactivé : choisissez-en un autre.`);
  }
  const merged = { ...(current ?? {}), ...input };
  const body =
    item.nature === 'prestation' ? buildService(item, input, merged, isNew) : buildOutlay(item, input, merged, { current, thirdParty });
  return {
    ...(isNew ? { item_id: item.id } : {}),
    label: item.label,
    nature: item.nature,
    estimated_amount: amountOrNull(merged.estimated_amount),
    ...body,
  };
}

module.exports = { buildLine, RECEIPT_TYPE_LABELS };
