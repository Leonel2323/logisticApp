// Dossiers DEB : ouverture (numéro DEB dans la transaction), rattachement au client, au booking et à ses
// conteneurs, annulation motivée, lignes justifiées. Chaque fonction d'écriture reçoit la transaction de
// l'appelant (audit.record) : dossier, numéro, conteneurs et journal réussissent ou échouent ensemble.
const fileModel = require('../models/billingFileModel');
const billingItemModel = require('../models/billingItemModel');
const thirdPartyModel = require('../models/thirdPartyModel');
const invoiceModel = require('../models/invoiceModel');
const receiptModel = require('../models/receiptModel');
const counter = require('./counterService');
const settingsService = require('./settingsService');
const { buildLine } = require('./billingLineRules');
const { isJustified, summarizeFile, effectiveVatRate, paymentSituation } = require('./billingMath');
const { todayInDouala } = require('../validations/dates');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const FROZEN = {
  annule: 'Dossier annulé : il ne change plus.',
  facture: 'Dossier facturé : il ne change plus.',
};
const CANCEL_REFUSED = {
  annule: FROZEN.annule,
  facture: 'Dossier facturé : annulez d’abord sa facture.',
};
const LINES_FROZEN = 'Dossier annulé : ses lignes ne changent plus.';
const SERVICE_AFTER_INVOICE = 'Dossier facturé : seuls un débours ou une caution s’ajoutent, pour une facture complémentaire.';
const INVOICED_LINE = 'Ligne facturée : elle ne change plus (seule la date de récupération d’une caution s’enregistre encore).';
const INVOICED_LINE_REMOVAL = 'Ligne facturée : elle ne se retire plus.';

const FILE_FIELDS = [
  'client_id',
  'booking_id',
  'legacy_ref',
  'customs_regime',
  'bl_number',
  'vessel',
  'shipping_agent',
  'goods_description',
  'clearance_place',
  'taxable_value',
  'repertoire_number',
  'ct_number',
];

const pick = (data, fields) => Object.fromEntries(fields.filter((field) => field in data).map((field) => [field, data[field]]));

async function assertClient(clientId, trx) {
  if (!(await fileModel.findClient(clientId, trx))) throw httpError(400, `Le client #${clientId} n'existe pas.`);
}

/** Booking actif du dossier, ou null si le dossier n'en a pas ; 400 s'il est inconnu ou supprimé. */
async function findBooking(bookingId, trx) {
  if (!bookingId) return null;
  const booking = await fileModel.findActiveBooking(bookingId, trx);
  if (!booking) throw httpError(400, `Le booking #${bookingId} n’existe pas ou a été supprimé.`);
  return booking;
}

/** Un dossier rattaché à un booking est au nom du client de ce booking (fiches liées et soldes cohérents). */
function assertBookingClient(booking, clientId) {
  if (booking?.client_id == null) return;
  if (Number(booking.client_id) !== Number(clientId)) {
    throw httpError(400, `Le dossier doit être au nom du client du booking ${booking.booking_number}.`);
  }
}

/**
 * Conteneurs du dossier : ils appartiennent au booking choisi et ne figurent dans aucun autre dossier non
 * annulé. Les conteneurs sont verrouillés jusqu'à la fin de la transaction.
 */
async function assertContainers({ booking, containerIds, fileId }, trx) {
  if (containerIds.length === 0) return;
  if (!booking) throw httpError(400, 'Choisissez le booking des conteneurs du dossier.');

  const containers = await fileModel.lockContainers(containerIds, trx);
  if (containers.length !== containerIds.length) throw httpError(400, 'Conteneur introuvable : il a peut-être été supprimé.');
  const stranger = containers.find((container) => container.booking_id !== booking.id);
  if (stranger) {
    throw httpError(400, `Le conteneur ${stranger.container_number} n’appartient pas au booking ${booking.booking_number}.`);
  }
  const [taken] = await fileModel.findTakenContainers(containerIds, fileId, trx);
  if (taken) throw httpError(409, `Le conteneur ${taken.container_number} figure déjà dans le dossier ${taken.number}.`);
}

/** Dossier verrouillé et encore ouvert ; 404 s'il n'existe pas, 409 s'il est annulé ou facturé. */
async function lockOpen(fileId, messages, trx) {
  const file = await fileModel.lockById(fileId, trx);
  if (!file) throw httpError(404, 'Dossier introuvable.');
  if (file.status !== 'ouvert') throw httpError(409, messages[file.status] ?? FROZEN.annule);
  return file;
}

/**
 * Dossier verrouillé dont les lignes peuvent encore changer : ouvert, ou facturé (débours et cautions arrivés
 * après la facture principale, pour une facture complémentaire). 404 s'il n'existe pas, 409 s'il est annulé.
 */
async function lockForLines(fileId, trx) {
  const file = await fileModel.lockById(fileId, trx);
  if (!file) throw httpError(404, 'Dossier introuvable.');
  if (file.status === 'annule') throw httpError(409, LINES_FROZEN);
  return file;
}

/** Ouverture : numéro DEB de l'année de Douala, consommé seulement si tout le reste réussit. */
async function create(actor, data, trx) {
  await assertClient(data.client_id, trx);
  const containerIds = data.container_ids ?? [];
  const booking = await findBooking(data.booking_id ?? null, trx);
  assertBookingClient(booking, data.client_id);
  await assertContainers({ booking, containerIds, fileId: null }, trx);

  const today = todayInDouala();
  const number = await counter.next(trx, 'DEB', today);
  const file = await fileModel.insert({ number, ...pick(data, FILE_FIELDS), opened_on: today, created_by: actor.id }, trx);
  if (containerIds.length > 0) await fileModel.replaceContainers(file.id, containerIds, trx);
  return file;
}

/** Modification partielle d'un dossier ouvert ; container_ids, s'il est envoyé, remplace l'ensemble. */
async function update(actor, id, data, trx) {
  const file = await lockOpen(id, FROZEN, trx);
  if ('client_id' in data) await assertClient(data.client_id, trx);
  const attachmentsChange = 'booking_id' in data || 'container_ids' in data;
  if (attachmentsChange || 'client_id' in data) {
    const booking = await findBooking('booking_id' in data ? data.booking_id : file.booking_id, trx);
    assertBookingClient(booking, 'client_id' in data ? data.client_id : file.client_id);
    if (attachmentsChange) {
      const containerIds = 'container_ids' in data ? data.container_ids : await fileModel.containerIdsOf(id, trx);
      await assertContainers({ booking, containerIds, fileId: id }, trx);
    }
  }

  const changes = pick(data, FILE_FIELDS);
  const updated = Object.keys(changes).length > 0 ? await fileModel.update(id, changes, trx) : file;
  if ('container_ids' in data) await fileModel.replaceContainers(id, data.container_ids, trx);
  return updated;
}

/** Annulation motivée et définitive : le numéro DEB reste attribué et visible. */
async function cancel(actor, id, reason, trx) {
  await lockOpen(id, CANCEL_REFUSED, trx);
  return fileModel.update(id, { status: 'annule', cancel_reason: reason, cancelled_at: new Date(), cancelled_by: actor.id }, trx);
}

async function findItem(itemId, trx) {
  const item = await billingItemModel.findById(itemId, trx);
  if (!item) throw httpError(400, 'Libellé du catalogue introuvable.');
  return item;
}

async function findThirdParty(thirdPartyId, trx) {
  if (thirdPartyId == null) return undefined;
  const thirdParty = await thirdPartyModel.findById(thirdPartyId, trx);
  if (!thirdParty) throw httpError(400, 'Tiers introuvable.');
  return thirdParty;
}

async function findOwnLine(fileId, lineId, trx) {
  const line = await fileModel.findLine(fileId, lineId, trx);
  if (!line) throw httpError(404, 'Ligne introuvable.');
  return line;
}

async function addLine(actor, fileId, data, trx) {
  const file = await lockForLines(fileId, trx);
  const item = await findItem(data.item_id, trx);
  if (file.status === 'facture' && item.nature === 'prestation') throw httpError(409, SERVICE_AFTER_INVOICE);
  const thirdParty = await findThirdParty(data.third_party_id, trx);
  const line = buildLine({ item, input: data, thirdParty });
  return fileModel.insertLine({ ...line, file_id: fileId, created_by: actor.id }, trx);
}

async function updateLine(actor, fileId, lineId, data, trx) {
  await lockForLines(fileId, trx);
  const current = await findOwnLine(fileId, lineId, trx);
  const item = await findItem(current.item_id, trx);
  if (current.invoice_id != null) {
    // Ligne facturée : figée, sauf la date de récupération d'une caution (le remboursement viendra plus tard).
    if (Object.keys(data).some((field) => field !== 'recovered_at')) throw httpError(409, INVOICED_LINE);
    const recoveredAt = data.recovered_at ?? null;
    if (recoveredAt !== null && (item.nature !== 'caution' || current.actual_amount == null)) {
      throw httpError(400, 'Seule une caution payée se récupère.');
    }
    return fileModel.updateLine(fileId, lineId, { recovered_at: recoveredAt }, trx);
  }
  const thirdParty = await findThirdParty('third_party_id' in data ? data.third_party_id : current.third_party_id, trx);
  return fileModel.updateLine(fileId, lineId, buildLine({ item, input: data, current, thirdParty }), trx);
}

async function removeLine(actor, fileId, lineId, trx) {
  await lockForLines(fileId, trx);
  const line = await findOwnLine(fileId, lineId, trx);
  if (line.invoice_id != null) throw httpError(409, INVOICED_LINE_REMOVAL);
  await fileModel.deleteLine(fileId, lineId, trx);
  return line;
}

/**
 * Fiche : lignes marquées justifiées ou non, situation (prévu, réel, écart), estimation à la TVA en vigueur
 * et factures du dossier.
 */
/** Situation de paiement du dossier : facturé, encaissé net, solde, statut (calculés à chaque lecture). */
async function paymentOf(fileId, status) {
  const fileStatus = status ?? (await fileModel.findById(fileId))?.status;
  const totals = await receiptModel.totalsForFile(fileId);
  return { ...paymentSituation({ fileStatus, ...totals }), provisions: totals.provisions, settlements: totals.settlements, refunds: totals.refunds };
}

async function detail(id) {
  const file = await fileModel.findDetail(id);
  if (!file) throw httpError(404, 'Dossier introuvable.');
  const [vat, invoices, receipts, payment] = await Promise.all([
    settingsService.getCurrent('vat'),
    invoiceModel.findByFile(id),
    receiptModel.findByFile(id),
    paymentOf(id, file.status),
  ]);
  const lines = file.lines.map((line) => ({ ...line, justified: isJustified(line) }));
  return {
    ...file,
    lines,
    invoices,
    receipts,
    payment,
    summary: summarizeFile({ lines, vat }),
    vat: { ...vat, effective_rate: effectiveVatRate(vat) },
  };
}

module.exports = { create, update, cancel, addLine, updateLine, removeLine, detail, paymentOf };
