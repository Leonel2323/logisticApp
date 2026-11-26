// Factures : aperçu, émission (numéro FAC ou SPC dans la transaction), annulation motivée, vérification
// publique. Chaque écriture reçoit la transaction de l'appelant (audit.record) : facture, lignes figées,
// numéro, dossier et journal réussissent ou échouent ensemble.
const invoiceModel = require('../models/invoiceModel');
const receiptModel = require('../models/receiptModel');
const fileModel = require('../models/billingFileModel');
const billingFileService = require('./billingFileService');
const counter = require('./counterService');
const settingsService = require('./settingsService');
const { prepareInvoice } = require('./invoiceRules');
const { effectiveVatRate } = require('./billingMath');
const { generateVerificationCode, sameCode } = require('../utils/shareToken');
const { todayInDouala } = require('../validations/dates');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const NOT_FOUND = 'Facture introuvable.';
const FILE_CANCELLED = 'Dossier annulé : il ne se facture pas.';
const CONFIRM_EXAMPLE = 'L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : confirmez l’émission pour continuer.';

/** Paramètres en vigueur le jour de l'émission : TVA, identité de FORTRANS, date de démarrage. */
async function currentSettings(day, trx) {
  const [vat, legalIdentity, start] = await Promise.all([
    settingsService.getCurrent('vat', day, trx),
    settingsService.getCurrent('legal_identity', day, trx),
    settingsService.getCurrent('billing_start_date', day, trx),
  ]);
  return { vat, legalIdentity, startDate: start.date };
}

async function prepare(file, day, trx) {
  const { vat, legalIdentity, startDate } = await currentSettings(day, trx);
  // Les provisions déjà reçues se déduisent de la facture principale (un complément n'en porte pas).
  const { provisions } = await receiptModel.totalsForFile(file.id, trx);
  const prepared = prepareInvoice({ file, vat, legalIdentity, startDate, today: day, provisions });
  return { ...prepared, vat: { ...vat, effective_rate: effectiveVatRate(vat) }, legalIdentity, startDate };
}

/** Aperçu de la facture qu'émettrait le dossier aujourd'hui. Aucun numéro n'est consommé. */
async function preview(fileId) {
  const file = await fileModel.findDetail(fileId);
  if (!file) throw httpError(404, 'Dossier introuvable.');
  if (file.status === 'annule') throw httpError(409, FILE_CANCELLED);
  const prepared = await prepare(file, todayInDouala());
  return {
    file: { id: file.id, number: file.number, status: file.status, client: file.client },
    kind: prepared.kind,
    is_specimen: prepared.is_specimen,
    series: prepared.series,
    start_date: prepared.startDate,
    vat: prepared.vat,
    lines: prepared.lines,
    totals: prepared.totals,
    blockers: prepared.blockers,
    warnings: prepared.warnings,
  };
}

/** Ce que la facture fige : qui l'émet, pour qui, sur quel dossier, à quel taux. */
function buildSnapshot(file, prepared, issuedByName) {
  const { client, booking } = file;
  return {
    issuer: prepared.legalIdentity,
    issued_by_name: issuedByName,
    client: {
      id: client.id,
      code: client.code,
      name: client.name,
      type: client.type,
      niu: client.niu ?? null,
      rccm: client.rccm ?? null,
      cni_number: client.cni_number ?? null,
      phone: client.phone ?? null,
      email: client.email ?? null,
      city: client.city ?? null,
      street: client.street ?? null,
    },
    file: {
      id: file.id,
      number: file.number,
      legacy_ref: file.legacy_ref ?? null,
      opened_on: file.opened_on,
      customs_regime: file.customs_regime ?? null,
      bl_number: file.bl_number ?? null,
      vessel: file.vessel ?? null,
      shipping_agent: file.shipping_agent ?? null,
      goods_description: file.goods_description ?? null,
      clearance_place: file.clearance_place ?? null,
      taxable_value: file.taxable_value ?? null,
      repertoire_number: file.repertoire_number ?? null,
      ct_number: file.ct_number ?? null,
    },
    booking: booking ? { number: booking.booking_number, shipping_company: booking.shipping_company ?? null } : null,
    containers: file.containers.map((container) => container.container_number),
    vat: prepared.vat,
    start_date: prepared.startDate,
  };
}

const invoiceLine = (invoiceId, line, index) => ({
  invoice_id: invoiceId,
  file_line_id: line.id,
  position: index + 1,
  label: line.label,
  nature: line.nature,
  account_number: line.account_number,
  quantity: line.quantity,
  unit_price: line.unit_price ?? null,
  amount: line.actual_amount,
  third_party_name: line.third_party_name ?? null,
  receipt_type: line.receipt_type ?? null,
  receipt_ref: line.receipt_ref ?? null,
  receipt_date: line.receipt_date ?? null,
});

/**
 * Émission : le dossier est verrouillé (aucune ligne ne change pendant l'émission), tout est vérifié avant de
 * consommer le numéro. Facture principale sur un dossier ouvert (il passe à « facture ») ; complément de
 * débours sur un dossier facturé.
 */
async function issue(actor, fileId, { confirm_example_identity: confirmExample = false } = {}, trx) {
  const locked = await fileModel.lockById(fileId, trx);
  if (!locked) throw httpError(404, 'Dossier introuvable.');
  if (locked.status === 'annule') throw httpError(409, FILE_CANCELLED);
  const file = await fileModel.findDetail(fileId, trx);

  const today = todayInDouala();
  const prepared = await prepare(file, today, trx);
  // L'aperçu montre déjà tous les empêchements ; ici, le premier suffit (un message, traduisible).
  if (prepared.blockers.length > 0) throw httpError(409, prepared.blockers[0].message);
  if (prepared.legalIdentity?.is_example && confirmExample !== true) throw httpError(409, CONFIRM_EXAMPLE);

  const issuedByName = await invoiceModel.findUserName(actor.id, trx);
  const number = await counter.next(trx, prepared.series, today);
  const invoice = await invoiceModel.insert(
    {
      number,
      verification_code: generateVerificationCode(),
      file_id: file.id,
      client_id: file.client_id,
      kind: prepared.kind,
      is_specimen: prepared.is_specimen,
      issued_on: today,
      issued_by: actor.id,
      vat_base_rate_bp: prepared.vat.base_rate_bp,
      vat_additional_pct: prepared.vat.additional_pct,
      ...prepared.totals,
      snapshot: buildSnapshot(file, prepared, issuedByName),
    },
    trx
  );
  await invoiceModel.insertLines(
    prepared.lines.map((line, index) => invoiceLine(invoice.id, line, index)),
    trx
  );
  const attached = await invoiceModel.attachLines(
    invoice.id,
    file.id,
    prepared.lines.map((line) => line.id),
    trx
  );
  // Le verrou du dossier l'interdit ; si une ligne avait tout de même changé, rien n'est émis.
  if (attached !== prepared.lines.length) throw httpError(409, 'Le dossier a changé pendant l’émission : réessayez.');
  if (prepared.kind === 'principale') await fileModel.update(file.id, { status: 'facture' }, trx);
  return invoice;
}

/**
 * Annulation motivée et définitive (le numéro reste attribué et visible). Les lignes redeviennent modifiables
 * et facturables ; le dossier d'une facture principale redevient ouvert. Verrou du dossier d'abord, comme à
 * l'émission : deux opérations sur un même dossier ne se croisent jamais.
 */
async function cancel(actor, invoiceId, reason, trx) {
  const found = await invoiceModel.findById(invoiceId, trx);
  if (!found) throw httpError(404, NOT_FOUND);
  await fileModel.lockById(found.file_id, trx);
  const invoice = await invoiceModel.lockById(invoiceId, trx);
  if (invoice.status === 'annulee') throw httpError(409, 'Facture déjà annulée.');
  if (invoice.kind === 'principale') {
    const [complement] = await invoiceModel.findActiveComplements(invoice.file_id, trx);
    if (complement) throw httpError(409, `Annulez d’abord la facture complémentaire ${complement.number} de ce dossier.`);
  }

  const cancelled = await invoiceModel.update(
    invoiceId,
    { status: 'annulee', cancel_reason: reason, cancelled_at: new Date(), cancelled_by: actor.id },
    trx
  );
  await invoiceModel.releaseLines(invoiceId, trx);
  if (invoice.kind === 'principale') await fileModel.update(invoice.file_id, { status: 'ouvert' }, trx);
  return cancelled;
}

/** Fiche : la facture et son dossier (booking, situation de paiement calculée à la lecture). */
async function detail(id) {
  const invoice = await invoiceModel.findDetail(id);
  if (!invoice) throw httpError(404, NOT_FOUND);
  const payment = await billingFileService.paymentOf(invoice.file.id, invoice.file.status);
  return { ...invoice, file: { ...invoice.file, payment } };
}

/**
 * Vérification publique (QR du PDF) : numéro + code. Un numéro inconnu et un mauvais code donnent la même
 * réponse (null). Ne révèle que l'essentiel pour juger de l'authenticité d'un papier.
 */
async function verify(number, code) {
  const invoice = await invoiceModel.findByNumber(number);
  if (!invoice || !sameCode(invoice.verification_code, code)) return null;
  const snapshot = invoice.snapshot ?? {};
  return {
    number: invoice.number,
    status: invoice.status,
    is_specimen: invoice.is_specimen,
    kind: invoice.kind,
    issued_on: invoice.issued_on,
    cancelled_at: invoice.cancelled_at ?? null,
    issuer_name: snapshot.issuer?.company_name ?? null,
    client_name: snapshot.client?.name ?? null,
    file_number: snapshot.file?.number ?? null,
    gross_total: invoice.gross_total,
    net_to_pay: invoice.net_to_pay,
  };
}

module.exports = { preview, issue, cancel, detail, verify, buildSnapshot };
