const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { LABELS } = require('../locales/documents');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');
const env = require('../config/env');

// Bon de sortie en PDF (A4, une page). Tout ce qui est affiché vient du bon lui-même (saisies + instantané
// figé à l'émission) : le PDF d'un bon est identique aujourd'hui et dans un an. Helvetica (WinAnsi) :
// accents latins sûrs ; les espaces spéciaux de Intl sont remplacés avant l'écriture.

const TIME_ZONE = 'Africa/Douala';
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 36, bottom: 24, left: 40, right: 40 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
const COLUMN_GAP = 20;
const COLUMN_WIDTH = (CONTENT_WIDTH - COLUMN_GAP) / 2;

const COLORS = { ink: '#0f172a', muted: '#475569', line: '#cbd5e1', soft: '#f1f5f9', danger: '#b91c1c', dangerSoft: '#fee2e2' };

/** Adresse que le QR et le pied de page donnent pour vérifier le bon (page publique, sans compte). */
const verificationUrl = (document) => `${env.appPublicUrl}/verification/${document.document_number}/${document.verification_code}`;

// Espaces insécables (U+00A0, U+202F) et apostrophes typographiques : hors de la police du PDF.
const clean = (text) => String(text).replace(/[\u202f\u00a0]/g, ' ').replace(/[\u2018\u2019]/g, "'");

/** « 20/10/2026 09:30 » (fr) / « 20 Oct 2026 09:30 » (en), toujours à l'heure de Douala. */
function formatDateTime(value, language) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const options =
    language === 'en'
      ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const parts = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'fr-FR', { ...options, timeZone: TIME_ZONE }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? '';
  const day = language === 'en' ? `${get('day')} ${get('month')} ${get('year')}` : `${get('day')}/${get('month')}/${get('year')}`;
  return clean(`${day} ${get('hour')}:${get('minute')}`);
}

// Une valeur très longue est coupée (…) pour que le bon tienne toujours sur une page ; le texte complet
// reste dans la fiche et dans l'API.
const MAX_VALUE_LINES = 2;
const MAX_NOTE_LINES = 4;
const MAX_BANNER_LINES = 3;

const resolveLanguage = (requested, fallback) => [requested, fallback, DEFAULT_LANGUAGE].find((lang) => LANGUAGES.includes(lang));

/**
 * Lignes « libellé / valeur » de chaque section, sans valeur vide (une section vide disparaît).
 * Séparé du dessin : testé seul, et la page publique peut afficher les mêmes lignes.
 */
function buildSections(document, language) {
  const t = LABELS[language];
  const s = document.snapshot ?? {};
  const container = s.container ?? {};
  const pick = (rows) => rows.filter(([, value]) => value !== null && value !== undefined && value !== '');
  const withPhone = (client) => (client ? [client.name, client.phone].filter(Boolean).join(' - ') : null);

  const vessel = document.reason === 'export' ? [[t.fields.vessel, document.vessel_name], [t.fields.voyage, document.voyage_number]] : [];

  return {
    container: pick([
      [t.fields.containerNumber, container.number],
      [t.fields.type, container.type],
      [t.fields.state, t.states[container.state] ?? container.state],
      [t.fields.category, t.categories[container.category] ?? container.category],
      [t.fields.merchandise, container.merchandise],
      [t.fields.seal, document.seal_number],
    ]),
    booking: pick([
      [t.fields.bookingNumber, s.booking?.number],
      [t.fields.shippingCompany, s.booking?.shipping_company],
      [t.fields.shipper, withPhone(s.shipper)],
      [t.fields.consignee, withPhone(s.consignee)],
    ]),
    destination: pick([
      [t.fields.destinationType, t.destinationTypes[document.destination_type] ?? document.destination_type],
      [t.fields.destinationName, document.destination_name],
      [t.fields.destinationAddress, document.destination_address],
    ]),
    reason: pick([
      [t.fields.reason, t.reasons[document.reason] ?? document.reason],
      [t.fields.reasonNote, document.reason_note],
      ...vessel,
    ]),
    transport: pick([
      [t.fields.vehicle, s.vehicle ? `${s.vehicle.plate_number} (${t.vehicleTypes[s.vehicle.type] ?? s.vehicle.type})` : null],
      [t.fields.trailer, s.vehicle?.trailer_plate_number],
      [t.fields.driver, s.driver?.name],
      [t.fields.phone, s.driver?.phone],
      [t.fields.permit, s.driver?.permit_number],
    ]),
    exit: pick([
      [t.fields.arrivedAt, formatDateTime(s.arrived_at, language)],
      [t.fields.exitedAt, formatDateTime(s.exited_at, language)],
      [t.fields.treated, document.processed ? t.yes : t.no],
    ]),
    notes: document.notes ? String(document.notes) : null,
  };
}

/** PDF du bon dans la langue demandée (par défaut celle du bon, sinon le français). Renvoie un Buffer. */
async function renderExitDocument(document, { language, issuerName } = {}) {
  const lang = resolveLanguage(language, document.language);
  const t = LABELS[lang];
  const sections = buildSections(document, lang);
  const url = verificationUrl(document);
  const qr = await QRCode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 0, width: 240, type: 'png' });
  const cancelled = Boolean(document.cancelled_at);

  const pdf = new PDFDocument({
    size: 'A4',
    margins: MARGIN,
    autoFirstPage: true,
    info: {
      Title: `${t.title} ${document.document_number}`,
      Author: t.company,
      Subject: document.snapshot?.container?.number ?? '',
      Creator: 'FORTRANS Logistics',
      CreationDate: new Date(document.issued_at),
    },
  });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const write = (text, x, y, options = {}) => pdf.text(clean(text), x, y, { lineBreak: true, ...options });
  // Texte plafonné à `lines` lignes (ellipse au-delà) : renvoie la hauteur occupée et les options de dessin.
  const capped = (text, width, lines) => {
    const max = lines * pdf.currentLineHeight(true);
    const height = Math.min(pdf.heightOfString(clean(text), { width }), max);
    return { height, options: { width, height: max, ellipsis: true } };
  };

  // ─── En-tête : société, titre, numéro, QR ───
  pdf.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink);
  write(t.company, MARGIN.left, MARGIN.top, { width: 300 });
  pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted);
  write(t.tagline, MARGIN.left, MARGIN.top + 20, { width: 300 });

  pdf.font('Helvetica-Bold').fontSize(24).fillColor(COLORS.ink);
  write(t.title, MARGIN.left, MARGIN.top + 48, { width: 400 });
  pdf.font('Courier-Bold').fontSize(14);
  write(`${t.number} ${document.document_number}`, MARGIN.left, MARGIN.top + 80, { width: 400 });
  pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted);
  const issued = [`${t.issuedAt} ${formatDateTime(document.issued_at, lang)}`, issuerName ? `${t.issuedBy} ${issuerName}` : null].filter(Boolean).join(' ');
  write(issued, MARGIN.left, MARGIN.top + 100, { width: 400 });

  const qrSize = 92;
  pdf.image(qr, PAGE.width - MARGIN.right - qrSize, MARGIN.top, { width: qrSize, height: qrSize });
  pdf.font('Courier').fontSize(7.5).fillColor(COLORS.muted);
  write(document.verification_code, PAGE.width - MARGIN.right - qrSize, MARGIN.top + qrSize + 4, { width: qrSize, align: 'center' });

  let y = MARGIN.top + 130;

  // ─── Bandeau d'annulation ───
  if (cancelled) {
    const reason = `${t.cancelledNotice} ${t.cancelledOn} ${formatDateTime(document.cancelled_at, lang)}. ${t.cancelReason} : ${document.cancel_reason ?? '-'}`;
    pdf.font('Helvetica-Bold').fontSize(9);
    const banner = capped(reason, CONTENT_WIDTH - 16, MAX_BANNER_LINES);
    pdf.rect(MARGIN.left, y, CONTENT_WIDTH, banner.height + 14).fill(COLORS.dangerSoft);
    pdf.fillColor(COLORS.danger);
    write(reason, MARGIN.left + 8, y + 7, banner.options);
    y += banner.height + 24;
  }

  // ─── Sections : deux colonnes, la ligne la plus haute des deux donne la hauteur ───
  const sectionHeight = (title, rows, width) => {
    pdf.font('Helvetica-Bold').fontSize(10);
    let height = 22;
    rows.forEach(([label, value]) => {
      pdf.font('Helvetica').fontSize(8);
      const labelHeight = pdf.heightOfString(clean(label), { width: 88 });
      pdf.font('Helvetica-Bold').fontSize(9.5);
      height += Math.max(labelHeight, capped(value, width - 96, MAX_VALUE_LINES).height) + 5;
    });
    return height + 4;
  };

  const drawSection = (title, rows, x, top, width) => {
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.muted);
    write(title.toUpperCase(), x, top, { width, characterSpacing: 0.6 });
    pdf.moveTo(x, top + 13).lineTo(x + width, top + 13).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    let cursor = top + 20;
    rows.forEach(([label, value]) => {
      pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
      const labelHeight = pdf.heightOfString(clean(label), { width: 88 });
      write(label, x, cursor + 1, { width: 88 });
      pdf.font('Helvetica-Bold').fontSize(9.5).fillColor(COLORS.ink);
      const box = capped(value, width - 96, MAX_VALUE_LINES);
      write(value, x + 96, cursor, box.options);
      cursor += Math.max(labelHeight, box.height) + 5;
    });
  };

  const pairs = [
    [['container', t.sections.container], ['booking', t.sections.booking]],
    [['destination', t.sections.destination], ['reason', t.sections.reason]],
    [['transport', t.sections.transport], ['exit', t.sections.exit]],
  ];
  pairs.forEach(([left, right]) => {
    const leftRows = sections[left[0]];
    const rightRows = sections[right[0]];
    const height = Math.max(
      leftRows.length ? sectionHeight(left[1], leftRows, COLUMN_WIDTH) : 0,
      rightRows.length ? sectionHeight(right[1], rightRows, COLUMN_WIDTH) : 0
    );
    if (leftRows.length) drawSection(left[1], leftRows, MARGIN.left, y, COLUMN_WIDTH);
    if (rightRows.length) drawSection(right[1], rightRows, MARGIN.left + COLUMN_WIDTH + COLUMN_GAP, y, COLUMN_WIDTH);
    y += height + 6;
  });

  if (sections.notes) {
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.muted);
    write(t.sections.notes.toUpperCase(), MARGIN.left, y, { width: CONTENT_WIDTH, characterSpacing: 0.6 });
    pdf.moveTo(MARGIN.left, y + 13).lineTo(MARGIN.left + CONTENT_WIDTH, y + 13).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    pdf.font('Helvetica').fontSize(9.5).fillColor(COLORS.ink);
    const notes = capped(sections.notes, CONTENT_WIDTH, MAX_NOTE_LINES);
    write(sections.notes, MARGIN.left, y + 20, notes.options);
    y += 20 + notes.height + 10;
  }

  // ─── Signatures : toujours en bas de page, au-dessus du pied ───
  const signatureTop = Math.max(y + 12, 640);
  const boxWidth = (CONTENT_WIDTH - 2 * 14) / 3;
  [t.signatures.yard, t.signatures.driver, t.signatures.receiver].forEach((title, index) => {
    const x = MARGIN.left + index * (boxWidth + 14);
    pdf.roundedRect(x, signatureTop, boxWidth, 80, 4).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink);
    write(title, x + 8, signatureTop + 7, { width: boxWidth - 16 });
    pdf.font('Helvetica').fontSize(7).fillColor(COLORS.muted);
    write(t.signatureHint, x + 8, signatureTop + 66, { width: boxWidth - 16 });
  });

  // ─── Pied : vérification ───
  const footerTop = signatureTop + 94;
  pdf.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
  write(`${t.verify} ${url}`, MARGIN.left, footerTop, { width: CONTENT_WIDTH });
  write(t.footer, MARGIN.left, footerTop + 11, { width: CONTENT_WIDTH });

  // ─── Filigrane d'annulation, par-dessus le contenu ───
  if (cancelled) {
    pdf.save();
    pdf.fillOpacity(0.13).fillColor(COLORS.danger).font('Helvetica-Bold').fontSize(96);
    pdf.rotate(-30, { origin: [PAGE.width / 2, PAGE.height / 2] });
    pdf.text(clean(t.cancelled), 0, PAGE.height / 2 - 48, { width: PAGE.width, align: 'center', lineBreak: false });
    pdf.restore();
  }

  pdf.end();
  return finished;
}

/** Nom du fichier téléchargé : « bon-de-sortie-BS-2026-000012.pdf ». */
const pdfFileName = (document) => `bon-de-sortie-${document.document_number}.pdf`;

module.exports = { renderExitDocument, buildSections, formatDateTime, verificationUrl, pdfFileName };
