const PDFDocument = require('pdfkit');
const { LABELS, HISTORY_LABELS } = require('../locales/documents');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');
const { formatDateTime } = require('./exitDocumentPdfService');

// Historique complet d'un conteneur en PDF (A4, autant de pages qu'il faut) : fiche, temps de séjour,
// compteurs, puis chaque mouvement du plus ancien au plus récent (bon, destination, plomb, annulation).
// L'en-tête du tableau se répète sur chaque page ; « Page x / y » est écrit une fois toutes les pages
// connues. Mêmes règles d'écriture que le bon (Helvetica / WinAnsi : espaces spéciaux remplacés).

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = { top: 36, bottom: 40, left: 40, right: 40 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
const FOOTER_HEIGHT = 30;
const COLUMN_GAP = 20;
const COLUMN_WIDTH = (CONTENT_WIDTH - COLUMN_GAP) / 2;
const COLORS = { ink: '#0f172a', muted: '#475569', line: '#cbd5e1', soft: '#f1f5f9', danger: '#b91c1c', dangerSoft: '#fef2f2' };

// Colonnes du tableau (largeurs en points, total = largeur utile).
const COLUMNS = [
  ['index', 22],
  ['movement', 74],
  ['date', 70],
  ['transport', 92],
  ['details', 182],
  ['author', CONTENT_WIDTH - 22 - 74 - 70 - 92 - 182],
];
const CELL_PADDING = 4;
// Une cellule ne dépasse jamais ce nombre de lignes : une ligne du tableau tient toujours sur une page.
const MAX_CELL_LINES = 8;

const clean = (text) => String(text ?? '').replace(/[  ]/g, ' ').replace(/[‘’]/g, "'");
const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
const resolveLanguage = (requested) => [requested, DEFAULT_LANGUAGE].find((lang) => LANGUAGES.includes(lang));

/** « 10 j 5 h », « 2 h 05 min », « 45 min » (fr) ; « 10 d 5 h » (en). null si la durée est inconnue. */
function formatDuration(minutes, language) {
  if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return null;
  const total = Math.max(0, Math.floor(Number(minutes)));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  const day = language === 'en' ? 'd' : 'j';
  if (days > 0) return hours > 0 ? `${days} ${day} ${hours} h` : `${days} ${day}`;
  if (hours > 0) return rest > 0 ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
  return `${rest} min`;
}

/** Nom du fichier : « historique-MSCU1234567.pdf ». */
const historyFileName = (container) => `historique-${container.container_number}.pdf`;

/** Contenu de chaque ligne du tableau (texte déjà mis en forme). Séparé du dessin : testé seul. */
function buildHistoryRows(history, language) {
  const t = HISTORY_LABELS[language];
  const d = LABELS[language];
  return history.movements.map((movement, position) => {
    const slip = movement.exit_document;
    const cancelled = Boolean(movement.cancelled_at);
    const details = [];
    if (slip) {
      details.push(fill(slip.cancelled_at ? t.slipCancelled : t.slip, { number: slip.document_number }));
      const place = slip.destination_name ? fill(t.to, { place: slip.destination_name }) : null;
      const reason = d.reasons[slip.reason] ?? slip.reason;
      if (place) details.push(reason ? `${place} (${reason})` : place);
      if (slip.vessel_name) details.push(fill(t.vessel, { vessel: slip.vessel_name }));
      if (slip.seal_number) details.push(fill(t.seal, { seal: slip.seal_number }));
      if (slip.processed && !cancelled) details.push(t.treated);
    }
    // Sortie enregistrée avant l'existence des bons (ou reprise de l'ancien historique) : on le dit.
    if (movement.movement_type === 'OUT' && !slip) details.push(t.noSlip);
    if (movement.source === 'migration') details.push(t.imported);
    if (cancelled) {
      const by = movement.cancelled_by_full_name ? ` ${fill(t.cancelledBy, { name: movement.cancelled_by_full_name })}` : '';
      details.push(`${fill(t.cancelled, { date: formatDateTime(movement.cancelled_at, language) })}${by}`);
      if (movement.cancel_reason) details.push(fill(t.cancelReason, { reason: movement.cancel_reason }));
    }
    return {
      index: String(position + 1),
      movement: t.kinds[movement.kind] ?? movement.movement_type,
      date: formatDateTime(movement.movement_datetime, language) ?? '',
      transport: [movement.vehicle_plate, movement.driver_name].filter(Boolean).join('\n'),
      details: details.join('\n'),
      author: movement.user_full_name ?? t.unknownAuthor,
      cancelled,
    };
  });
}

/**
 * PDF de l'historique d'un conteneur. Renvoie un Buffer.
 * @param {{ container: Object, movements: Object[], dwell: Object|null, summary: Object, generated_at: string }} history
 * @param {{ language?: 'fr'|'en', generatedBy?: string }} options
 */
async function renderContainerHistory(history, { language, generatedBy } = {}) {
  const lang = resolveLanguage(language);
  const t = HISTORY_LABELS[lang];
  const d = LABELS[lang];
  const { container, dwell, summary } = history;
  const rows = buildHistoryRows(history, lang);

  const pdf = new PDFDocument({
    size: 'A4',
    margins: MARGIN,
    bufferPages: true,
    info: { Title: `${t.title} ${container.container_number}`, Author: d.company, Subject: container.container_number, Creator: 'FORTRANS Logistics' },
  });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const write = (text, x, y, options = {}) => pdf.text(clean(text), x, y, { lineBreak: true, ...options });
  const bottomLimit = PAGE.height - MARGIN.bottom - FOOTER_HEIGHT;
  const generated = [fill(t.generated, { date: formatDateTime(history.generated_at, lang) }), generatedBy ? fill(t.generatedBy, { name: generatedBy }) : null]
    .filter(Boolean)
    .join(' ');

  // ─── En-tête : complet sur la première page, réduit sur les suivantes ───
  function firstHeader() {
    pdf.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink);
    write(d.company, MARGIN.left, MARGIN.top, { width: 300 });
    pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted);
    write(d.tagline, MARGIN.left, MARGIN.top + 20, { width: 300 });
    write(generated, MARGIN.left + 300, MARGIN.top + 4, { width: CONTENT_WIDTH - 300, align: 'right' });
    pdf.font('Helvetica-Bold').fontSize(20).fillColor(COLORS.ink);
    write(t.title, MARGIN.left, MARGIN.top + 46, { width: CONTENT_WIDTH });
    pdf.font('Courier-Bold').fontSize(15);
    write(container.container_number, MARGIN.left, MARGIN.top + 72, { width: CONTENT_WIDTH });
    return MARGIN.top + 100;
  }
  function compactHeader() {
    pdf.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.ink);
    write(`${d.company} - ${t.title}`, MARGIN.left, MARGIN.top, { width: 360 });
    pdf.font('Courier-Bold').fontSize(9);
    write(container.container_number, MARGIN.left + 360, MARGIN.top, { width: CONTENT_WIDTH - 360, align: 'right' });
    pdf.moveTo(MARGIN.left, MARGIN.top + 15).lineTo(MARGIN.left + CONTENT_WIDTH, MARGIN.top + 15).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    return MARGIN.top + 26;
  }

  // ─── Fiche : deux sections « libellé / valeur » côte à côte ───
  const valueHeight = (value, width) => {
    pdf.font('Helvetica-Bold').fontSize(9.5);
    return pdf.heightOfString(clean(value), { width });
  };
  function sectionHeight(rowsOfSection, width) {
    return 20 + rowsOfSection.reduce((sum, [, value]) => sum + Math.max(11, valueHeight(value, width - 96)) + 5, 0);
  }
  function drawSection(title, rowsOfSection, x, top, width) {
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.muted);
    write(title.toUpperCase(), x, top, { width, characterSpacing: 0.6 });
    pdf.moveTo(x, top + 13).lineTo(x + width, top + 13).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    let cursor = top + 20;
    rowsOfSection.forEach(([label, value]) => {
      pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
      write(label, x, cursor + 1, { width: 88 });
      const height = valueHeight(value, width - 96);
      pdf.fillColor(COLORS.ink);
      write(value, x + 96, cursor, { width: width - 96 });
      cursor += Math.max(11, height) + 5;
    });
  }
  const pick = (list) => list.filter(([, value]) => value !== null && value !== undefined && value !== '');
  // Le téléphone sur sa propre ligne : jamais coupé au milieu (E.164 complet).
  const party = (client) => (client ? [client.name, client.phone].filter(Boolean).join('\n') : null);
  const shipper = container.client ?? (container.booking?.client_name ? { name: container.booking.client_name, phone: container.booking.client_phone } : null);
  const identity = pick([
    [t.fields.number, container.container_number],
    [t.fields.type, container.type],
    [t.fields.state, d.states[container.state] ?? container.state],
    [t.fields.category, d.categories[container.category] ?? container.category],
    [t.fields.merchandise, container.merchandise],
    [t.fields.status, t.statuses[container.status] ?? container.status],
  ]);
  const attachment = pick([
    [t.fields.booking, container.booking?.booking_number],
    [t.fields.shippingCompany, container.booking?.shipping_company],
    [t.fields.shipper, party(shipper)],
    [t.fields.consignee, party(container.consignee)],
  ]);

  // ─── Compteurs : temps de séjour, sorties, retours, bons ───
  function drawKpis(top) {
    const gap = 10;
    const width = (CONTENT_WIDTH - 3 * gap) / 4;
    const dwellCaption = dwell
      ? [fill(t.dwellStates[dwell.state], { date: formatDateTime(dwell.started_at, lang) }), dwell.reconstructed ? t.reconstructed : null].filter(Boolean).join('. ')
      : '';
    const boxes = [
      [t.kpis.dwell, dwell ? formatDuration(dwell.minutes, lang) : t.noDwell, dwellCaption],
      [t.kpis.exits, String(summary.exits), ''],
      [t.kpis.returns, String(summary.returns), ''],
      [t.kpis.slips, String(summary.slips), summary.cancelled_slips > 0 ? fill(t.slipsCancelled, { count: summary.cancelled_slips }) : ''],
    ];
    // La première case (le temps de séjour) est plus large : sa légende tient sur deux lignes.
    const widths = [width * 1.6, width * 0.8, width * 0.8, width * 0.8];
    const height = 62;
    let x = MARGIN.left;
    boxes.forEach(([label, value, caption], index) => {
      const boxWidth = widths[index];
      pdf.roundedRect(x, top, boxWidth, height, 4).fill(COLORS.soft);
      pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
      write(label, x + 8, top + 7, { width: boxWidth - 16 });
      pdf.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink);
      write(value, x + 8, top + 19, { width: boxWidth - 16, lineBreak: false });
      if (caption) {
        pdf.font('Helvetica').fontSize(7).fillColor(COLORS.muted);
        write(caption, x + 8, top + 39, { width: boxWidth - 16, height: 20, ellipsis: true });
      }
      x += boxWidth + gap;
    });
    return top + height;
  }

  // ─── Tableau des mouvements ───
  const columnX = (() => {
    let x = MARGIN.left;
    return COLUMNS.map(([key, width]) => {
      const start = x;
      x += width;
      return { key, width, x: start };
    });
  })();
  function cellHeight(text, width, bold = false) {
    pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    const max = MAX_CELL_LINES * pdf.currentLineHeight(true);
    return Math.min(pdf.heightOfString(clean(text), { width: width - 2 * CELL_PADDING }), max);
  }
  function rowHeight(row) {
    return Math.max(...columnX.map(({ key, width }) => cellHeight(row[key] || ' ', width, key === 'movement'))) + 2 * CELL_PADDING + 2;
  }
  function drawTableHeader(top) {
    pdf.rect(MARGIN.left, top, CONTENT_WIDTH, 18).fill(COLORS.ink);
    pdf.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
    columnX.forEach(({ key, width, x }) => write(t.columns[key], x + CELL_PADDING, top + 5, { width: width - 2 * CELL_PADDING, lineBreak: false }));
    return top + 18;
  }
  function drawRow(row, top, height, striped) {
    if (row.cancelled) pdf.rect(MARGIN.left, top, CONTENT_WIDTH, height).fill(COLORS.dangerSoft);
    else if (striped) pdf.rect(MARGIN.left, top, CONTENT_WIDTH, height).fill(COLORS.soft);
    columnX.forEach(({ key, width, x }) => {
      const bold = key === 'movement';
      pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(row.cancelled && key === 'details' ? COLORS.danger : COLORS.ink);
      const max = MAX_CELL_LINES * pdf.currentLineHeight(true);
      write(row[key], x + CELL_PADDING, top + CELL_PADDING + 1, { width: width - 2 * CELL_PADDING, height: max, ellipsis: true });
    });
    pdf.moveTo(MARGIN.left, top + height).lineTo(MARGIN.left + CONTENT_WIDTH, top + height).lineWidth(0.5).strokeColor(COLORS.line).stroke();
  }

  // ─── Mise en page ───
  let y = firstHeader();
  const leftHeight = identity.length ? sectionHeight(identity, COLUMN_WIDTH) : 0;
  const rightHeight = attachment.length ? sectionHeight(attachment, COLUMN_WIDTH) : 0;
  if (identity.length) drawSection(t.sections.container, identity, MARGIN.left, y, COLUMN_WIDTH);
  if (attachment.length) drawSection(t.sections.attachment, attachment, MARGIN.left + COLUMN_WIDTH + COLUMN_GAP, y, COLUMN_WIDTH);
  y += Math.max(leftHeight, rightHeight) + 10;
  y = drawKpis(y) + 18;

  pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.muted);
  write(`${t.sections.movements.toUpperCase()} (${summary.movements})`, MARGIN.left, y, { width: CONTENT_WIDTH, characterSpacing: 0.6 });
  y += 16;

  if (rows.length === 0) {
    pdf.font('Helvetica').fontSize(9.5).fillColor(COLORS.muted);
    write(t.noMovement, MARGIN.left, y, { width: CONTENT_WIDTH });
  } else {
    y = drawTableHeader(y);
    rows.forEach((row, index) => {
      const height = rowHeight(row);
      if (y + height > bottomLimit) {
        pdf.addPage();
        y = drawTableHeader(compactHeader());
      }
      drawRow(row, y, height, index % 2 === 1);
      y += height;
    });
  }

  // ─── Pied de chaque page : origine du document et pagination ───
  const { start, count } = pdf.bufferedPageRange();
  for (let page = start; page < start + count; page += 1) {
    pdf.switchToPage(page);
    // Écrire sous la marge basse sans déclencher de nouvelle page.
    pdf.page.margins.bottom = 0;
    const top = PAGE.height - MARGIN.bottom - 16;
    pdf.moveTo(MARGIN.left, top - 6).lineTo(MARGIN.left + CONTENT_WIDTH, top - 6).lineWidth(0.5).strokeColor(COLORS.line).stroke();
    pdf.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
    write(t.footer, MARGIN.left, top, { width: CONTENT_WIDTH - 90, lineBreak: false });
    write(fill(t.page, { page: page - start + 1, pages: count }), MARGIN.left + CONTENT_WIDTH - 90, top, { width: 90, align: 'right', lineBreak: false });
  }

  pdf.end();
  return finished;
}

module.exports = { renderContainerHistory, buildHistoryRows, formatDuration, historyFileName };
