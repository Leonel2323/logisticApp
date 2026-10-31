const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { INVOICE_LABELS } = require('../locales/invoiceDocuments');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');
const env = require('../config/env');

// Facture en PDF (A4, autant de pages que de lignes). Tout ce qui est affiché vient de la facture elle-même
// (montants, lignes figées, instantané) : le PDF d'une facture est identique aujourd'hui et dans dix ans.
// Helvetica (WinAnsi) : accents latins sûrs ; les espaces spéciaux sont remplacés avant l'écriture.

const TIME_ZONE = 'Africa/Douala';
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 36, bottom: 36, left: 40, right: 40 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
const FOOTER_HEIGHT = 46;
const BOTTOM_LIMIT = PAGE.height - MARGIN.bottom - FOOTER_HEIGHT;
const COLORS = { ink: '#0f172a', muted: '#475569', line: '#cbd5e1', soft: '#f1f5f9', danger: '#b91c1c', dangerSoft: '#fee2e2', warn: '#92400e', warnSoft: '#fef3c7' };

/** Adresse que le QR et le pied de page donnent pour vérifier la facture (page publique, sans compte). */
const verificationUrl = (invoice) => `${env.appPublicUrl}/verification/facture/${invoice.number}/${invoice.verification_code}`;

const clean = (text) => String(text).replace(/[  ]/g, ' ').replace(/[‘’]/g, "'");

/** 9940218 → « 9 940 218 » (espaces simples : la police du PDF n'a pas d'espace fine). */
const formatAmount = (value) => {
  const sign = value < 0 ? '-' : '';
  return `${sign}${String(Math.abs(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
};

/** « 10/11/2026 » (fr) / « 10 Nov 2026 » (en) pour un jour AAAA-MM-JJ, sans fuseau. */
function formatDay(day, language) {
  if (!day) return null;
  const [year, month, date] = String(day).slice(0, 10).split('-');
  if (language === 'en') {
    const name = new Date(Date.UTC(Number(year), Number(month) - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
    return `${date} ${name} ${year}`;
  }
  return `${date}/${month}/${year}`;
}

function formatDateTime(value, language) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'fr-FR', {
    day: '2-digit',
    month: language === 'en' ? 'short' : '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? '';
  const day = language === 'en' ? `${get('day')} ${get('month')} ${get('year')}` : `${get('day')}/${get('month')}/${get('year')}`;
  return clean(`${day} ${get('hour')}:${get('minute')}`);
}

const resolveLanguage = (requested) => [requested, DEFAULT_LANGUAGE].find((lang) => LANGUAGES.includes(lang));
const rate = (value) => String(value).replace('.', ',');

/**
 * Blocs « libellé / valeur » du client et du dossier, sans valeur vide. Séparés du dessin : testés seuls.
 */
function buildParties(invoice, language) {
  const t = INVOICE_LABELS[language];
  const s = invoice.snapshot ?? {};
  const client = s.client ?? {};
  const file = s.file ?? {};
  const pick = (rows) => rows.filter(([, value]) => value !== null && value !== undefined && value !== '');
  const address = [client.street, client.city].filter(Boolean).join(', ');
  return {
    client: pick([
      [t.fields.code, client.code],
      [t.niu, client.niu],
      [t.rccm, client.rccm],
      [t.cni, client.cni_number],
      ['', address],
      [t.phone, client.phone],
    ]),
    file: pick([
      [t.file, file.number],
      [t.fields.legacyRef, file.legacy_ref],
      [t.fields.bl, file.bl_number],
      [t.fields.vessel, file.vessel],
      [t.fields.agent, file.shipping_agent],
      [t.fields.booking, s.booking?.number],
      [t.fields.containers, (s.containers ?? []).join(', ')],
      [t.fields.goods, file.goods_description],
      [t.fields.regime, file.customs_regime],
      [t.fields.clearance, file.clearance_place],
      [t.fields.repertoire, file.repertoire_number],
      [t.fields.ct, file.ct_number],
    ]),
  };
}

/** Lignes du total, dans l'ordre de la formule : Prestations TTC + Débours (cautions comprises) − Provisions. */
function buildTotals(invoice, language) {
  const t = INVOICE_LABELS[language];
  const vatRate = invoice.snapshot?.vat?.effective_rate;
  const rows = [];
  if (invoice.kind === 'principale') {
    rows.push([t.totals.servicesHt, invoice.prestations_ht]);
    rows.push([`${t.totals.vat} ${vatRate != null ? `${language === 'fr' ? rate(vatRate) : vatRate} %` : ''}`.trim(), invoice.vat_amount]);
    rows.push([t.totals.servicesTtc, invoice.prestations_ttc]);
  }
  rows.push([t.totals.outlays, invoice.debours]);
  if (invoice.cautions > 0) rows.push([t.totals.cautions, invoice.cautions]);
  rows.push([t.totals.gross, invoice.gross_total, 'strong']);
  if (invoice.provisions > 0) rows.push([t.totals.provisions, -invoice.provisions]);
  rows.push(invoice.net_to_pay < 0 ? [t.totals.refund, -invoice.net_to_pay, 'final'] : [t.totals.net, invoice.net_to_pay, 'final']);
  return rows;
}

/** PDF de la facture dans la langue demandée (français par défaut). Renvoie un Buffer. */
async function renderInvoice(invoice, { language } = {}) {
  const lang = resolveLanguage(language);
  const t = INVOICE_LABELS[lang];
  const s = invoice.snapshot ?? {};
  const issuer = s.issuer ?? {};
  const url = verificationUrl(invoice);
  const qr = await QRCode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 0, width: 240, type: 'png' });
  const cancelled = invoice.status === 'annulee';
  const parties = buildParties(invoice, lang);
  const title = t.titles[invoice.kind] ?? t.titles.principale;
  // Deux-points : précédé d'une espace en français seulement.
  const colon = lang === 'fr' ? ' : ' : ': ';

  const pdf = new PDFDocument({
    size: 'A4',
    margins: MARGIN,
    bufferPages: true,
    info: { Title: `${title} ${invoice.number}`, Author: issuer.company_name ?? '', Subject: s.client?.name ?? '', Creator: 'FORTRANS Logistics' },
  });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const write = (text, x, y, options = {}) => pdf.text(clean(text), x, y, { lineBreak: true, ...options });
  const heightOf = (text, width) => pdf.heightOfString(clean(text), { width });

  // ─── En-tête : émetteur (identité légale figée), QR ───
  const qrSize = 78;
  const headerWidth = CONTENT_WIDTH - qrSize - 16;
  pdf.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink);
  write(issuer.company_name ?? '', MARGIN.left, MARGIN.top, { width: headerWidth });
  pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
  const issuerLines = [
    [issuer.legal_form, issuer.niu ? `${t.niu} ${issuer.niu}` : null, issuer.rccm ? `${t.rccm} ${issuer.rccm}` : null].filter(Boolean).join(' · '),
    [issuer.address, issuer.city].filter(Boolean).join(', '),
    [issuer.phone ? `${t.phone} ${issuer.phone}` : null, issuer.email].filter(Boolean).join(' · '),
  ].filter(Boolean);
  let y = MARGIN.top + 20;
  issuerLines.forEach((line) => {
    write(line, MARGIN.left, y, { width: headerWidth });
    y += heightOf(line, headerWidth) + 1;
  });
  pdf.image(qr, PAGE.width - MARGIN.right - qrSize, MARGIN.top, { width: qrSize, height: qrSize });
  pdf.font('Courier').fontSize(7).fillColor(COLORS.muted);
  write(invoice.verification_code, PAGE.width - MARGIN.right - qrSize, MARGIN.top + qrSize + 3, { width: qrSize, align: 'center' });

  // ─── Titre, numéro, date, dossier ───
  y = Math.max(y + 10, MARGIN.top + qrSize + 18);
  pdf.font('Helvetica-Bold').fontSize(18).fillColor(COLORS.ink);
  write(title, MARGIN.left, y, { width: headerWidth });
  y += heightOf(title, headerWidth) + 2;
  pdf.font('Courier-Bold').fontSize(12);
  write(`${t.number} ${invoice.number}`, MARGIN.left, y, { width: CONTENT_WIDTH });
  y += 16;
  pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted);
  const meta = [`${t.date} ${formatDay(invoice.issued_on, lang)}`, `${t.file} ${s.file?.number ?? ''}`, s.issued_by_name ? `${t.issuedBy} ${s.issued_by_name}` : null]
    .filter(Boolean)
    .join(' · ');
  write(meta, MARGIN.left, y, { width: CONTENT_WIDTH });
  y += 18;

  // ─── Bandeaux : spécimen, identité d'exemple, annulation ───
  const banner = (text, fill, color) => {
    pdf.font('Helvetica-Bold').fontSize(8.5);
    const height = heightOf(text, CONTENT_WIDTH - 16);
    pdf.rect(MARGIN.left, y, CONTENT_WIDTH, height + 12).fill(fill);
    pdf.fillColor(color);
    write(text, MARGIN.left + 8, y + 6, { width: CONTENT_WIDTH - 16 });
    y += height + 18;
  };
  if (invoice.is_specimen) banner(t.specimenNotice, COLORS.warnSoft, COLORS.warn);
  if (issuer.is_example) banner(t.exampleIdentity, COLORS.warnSoft, COLORS.warn);
  if (cancelled) {
    banner(
      `${t.cancelledNotice} ${t.cancelledOn} ${formatDateTime(invoice.cancelled_at, lang)}. ${t.cancelReason}${colon}${invoice.cancel_reason ?? '-'}`,
      COLORS.dangerSoft,
      COLORS.danger
    );
  }

  // ─── Client et dossier, en deux colonnes ───
  const columnGap = 20;
  const columnWidth = (CONTENT_WIDTH - columnGap) / 2;
  const block = (heading, name, rows, x, top) => {
    pdf.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted);
    write(heading.toUpperCase(), x, top, { width: columnWidth, characterSpacing: 0.5 });
    pdf.moveTo(x, top + 12).lineTo(x + columnWidth, top + 12).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    let cursor = top + 18;
    if (name) {
      pdf.font('Helvetica-Bold').fontSize(10.5).fillColor(COLORS.ink);
      write(name, x, cursor, { width: columnWidth });
      cursor += heightOf(name, columnWidth) + 3;
    }
    rows.forEach(([label, value]) => {
      const text = label ? `${label}${colon}${value}` : String(value);
      pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.ink);
      write(text, x, cursor, { width: columnWidth });
      cursor += heightOf(text, columnWidth) + 2;
    });
    return cursor;
  };
  const leftEnd = block(t.sections.client, s.client?.name, parties.client, MARGIN.left, y);
  const rightEnd = block(t.sections.file, null, parties.file, MARGIN.left + columnWidth + columnGap, y);
  y = Math.max(leftEnd, rightEnd) + 14;

  // ─── Tableaux des lignes, sur plusieurs pages si besoin ───
  const ensureSpace = (height, redraw) => {
    if (y + height <= BOTTOM_LIMIT) return;
    pdf.addPage();
    y = MARGIN.top;
    if (redraw) redraw();
  };

  const table = (heading, columns, rows) => {
    if (rows.length === 0) return;
    const drawHeader = () => {
      pdf.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted);
      write(heading.toUpperCase(), MARGIN.left, y, { width: CONTENT_WIDTH, characterSpacing: 0.5 });
      y += 13;
      pdf.rect(MARGIN.left, y, CONTENT_WIDTH, 16).fill(COLORS.soft);
      pdf.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.muted);
      let x = MARGIN.left;
      columns.forEach((column) => {
        write(column.title, x + 4, y + 4.5, { width: column.width - 8, align: column.align ?? 'left', lineBreak: false, ellipsis: true });
        x += column.width;
      });
      y += 20;
    };
    ensureSpace(13 + 20 + 18, null);
    drawHeader();
    rows.forEach((cells) => {
      pdf.font('Helvetica').fontSize(8.5);
      const height = Math.max(...cells.map((cell, index) => heightOf(cell ?? '', columns[index].width - 8))) + 6;
      ensureSpace(height, drawHeader);
      let x = MARGIN.left;
      cells.forEach((cell, index) => {
        const column = columns[index];
        pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.ink);
        write(cell ?? '', x + 4, y, { width: column.width - 8, align: column.align ?? 'left' });
        x += column.width;
      });
      y += height;
      pdf.moveTo(MARGIN.left, y - 3).lineTo(MARGIN.left + CONTENT_WIDTH, y - 3).lineWidth(0.4).strokeColor(COLORS.line).stroke();
    });
    y += 10;
  };

  const lines = invoice.lines ?? [];
  const receiptOf = (line) =>
    [t.receiptTypes[line.receipt_type] ?? line.receipt_type, line.receipt_ref, formatDay(line.receipt_date, lang)].filter(Boolean).join(' · ');
  table(
    t.sections.services,
    [
      { title: t.columns.label, width: CONTENT_WIDTH - 250 },
      { title: t.columns.quantity, width: 50, align: 'right' },
      { title: t.columns.unitPrice, width: 100, align: 'right' },
      { title: t.columns.amountHt, width: 100, align: 'right' },
    ],
    lines.filter((line) => line.nature === 'prestation').map((line) => [line.label, String(line.quantity), formatAmount(line.unit_price ?? 0), formatAmount(line.amount)])
  );
  const outlayColumns = [
    { title: t.columns.label, width: CONTENT_WIDTH - 360 },
    { title: t.columns.thirdParty, width: 120 },
    { title: t.columns.receipt, width: 140 },
    { title: t.columns.amount, width: 100, align: 'right' },
  ];
  const outlayRow = (line) => [line.label, line.third_party_name, receiptOf(line), formatAmount(line.amount)];
  table(t.sections.outlays, outlayColumns, lines.filter((line) => line.nature === 'debours').map(outlayRow));
  table(t.sections.cautions, outlayColumns, lines.filter((line) => line.nature === 'caution').map(outlayRow));

  // ─── Totaux, à droite ───
  const totals = buildTotals(invoice, lang);
  const totalsWidth = 260;
  const totalsX = MARGIN.left + CONTENT_WIDTH - totalsWidth;
  ensureSpace(totals.length * 16 + 24, null);
  pdf.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
  write(t.amountsIn, totalsX, y, { width: totalsWidth, align: 'right' });
  y += 12;
  totals.forEach(([label, value, emphasis]) => {
    const final = emphasis === 'final';
    if (final) pdf.rect(totalsX, y - 3, totalsWidth, 20).fill(COLORS.ink);
    pdf.font(emphasis ? 'Helvetica-Bold' : 'Helvetica').fontSize(final ? 10 : 9).fillColor(final ? '#ffffff' : COLORS.ink);
    write(label, totalsX + 6, y + (final ? 2 : 0), { width: totalsWidth - 120, lineBreak: false, ellipsis: true });
    write(`${formatAmount(value)} ${t.currency}`, totalsX + totalsWidth - 116, y + (final ? 2 : 0), { width: 110, align: 'right', lineBreak: false });
    y += final ? 22 : 15;
    if (emphasis === 'strong') {
      pdf.moveTo(totalsX, y - 3).lineTo(totalsX + totalsWidth, y - 3).lineWidth(0.6).strokeColor(COLORS.line).stroke();
    }
  });
  y += 10;

  // ─── Règlement et mention légale ───
  const payment = [issuer.bank_name ? `${t.bank}${colon}${issuer.bank_name}` : null, issuer.bank_account ? `${t.account}${colon}${issuer.bank_account}` : null]
    .filter(Boolean)
    .join(' · ');
  const notes = [payment ? `${t.payment} — ${payment}` : null, issuer.invoice_footer].filter(Boolean);
  notes.forEach((note) => {
    pdf.font('Helvetica').fontSize(8.5);
    const height = heightOf(note, CONTENT_WIDTH);
    ensureSpace(height + 4, null);
    pdf.fillColor(COLORS.ink);
    write(note, MARGIN.left, y, { width: CONTENT_WIDTH });
    y += height + 4;
  });

  // ─── Sur chaque page : pied (vérification, numéro, pagination) et filigranes ───
  const range = pdf.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    pdf.switchToPage(index);
    const footerTop = PAGE.height - MARGIN.bottom - FOOTER_HEIGHT + 14;
    pdf.moveTo(MARGIN.left, footerTop - 6).lineTo(MARGIN.left + CONTENT_WIDTH, footerTop - 6).lineWidth(0.6).strokeColor(COLORS.line).stroke();
    pdf.font('Helvetica').fontSize(7).fillColor(COLORS.muted);
    write(`${t.verify} ${url}`, MARGIN.left, footerTop, { width: CONTENT_WIDTH - 90, lineBreak: false, ellipsis: true });
    write(`${invoice.number} · ${t.page} ${index + 1} ${t.of} ${range.count}`, MARGIN.left + CONTENT_WIDTH - 140, footerTop, { width: 140, align: 'right', lineBreak: false });
    const mark = cancelled ? t.cancelled : invoice.is_specimen ? t.specimen : null;
    if (mark) {
      pdf.save();
      pdf.fillOpacity(0.1).fillColor(cancelled ? COLORS.danger : COLORS.warn).font('Helvetica-Bold').fontSize(88);
      pdf.rotate(-30, { origin: [PAGE.width / 2, PAGE.height / 2] });
      pdf.text(clean(mark), 0, PAGE.height / 2 - 44, { width: PAGE.width, align: 'center', lineBreak: false });
      pdf.restore();
    }
  }

  pdf.end();
  return finished;
}

/** Nom du fichier téléchargé : « facture-FAC2600001.pdf ». */
const pdfFileName = (invoice) => `facture-${invoice.number}.pdf`;

module.exports = { renderInvoice, buildParties, buildTotals, formatAmount, formatDay, verificationUrl, pdfFileName };
