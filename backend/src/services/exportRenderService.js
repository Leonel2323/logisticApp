const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { EXPORT_LABELS } = require('../locales/exports');
const { formatDateTime } = require('./exitDocumentPdfService');
const { TIME_ZONE } = require('../validations/dates');

// Rendu d'un export de module, en PDF (A4 paysage, autant de pages qu'il faut) ou en Excel. Même
// contenu pour les deux : en-tête (module, date, auteur), filtres appliqués, synthèse du module, puis
// toutes les lignes. Mêmes règles d'écriture que les autres documents (Helvetica / WinAnsi : espaces
// spéciaux remplacés, apostrophes droites).

const PAGE = { width: 841.89, height: 595.28 };
const MARGIN = { top: 32, bottom: 34, left: 36, right: 36 };
const CONTENT_WIDTH = PAGE.width - MARGIN.left - MARGIN.right;
const FOOTER_HEIGHT = 26;
const COLORS = { ink: '#0f172a', muted: '#475569', line: '#cbd5e1', soft: '#f1f5f9', header: '#0f172a' };
const CELL_PADDING = 4;
const FONT_SIZE = 7.5;
// Une cellule ne dépasse jamais ce nombre de lignes : une ligne du tableau tient toujours sur une page.
const MAX_CELL_LINES = 6;

const clean = (text) => String(text ?? '').replace(/[  ]/g, ' ').replace(/[‘’]/g, "'");
const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
const LOCALES = { fr: 'fr-FR', en: 'en-GB' };
const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** Jour AAAA-MM-JJ → JJ/MM/AAAA (le même dans les deux langues, comme les écrans). */
const formatDay = (value) => {
  const match = value ? String(value).match(DAY) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
};

/** Valeur d'une cellule mise en forme pour le PDF (texte), selon le type de la colonne. */
function formatCell(value, type, language) {
  if (value === null || value === undefined || value === '') return '';
  if (type === 'number') {
    const number = Number(value);
    return Number.isFinite(number) ? clean(new Intl.NumberFormat(LOCALES[language], { maximumFractionDigits: 2 }).format(number)) : clean(value);
  }
  if (type === 'date') return formatDay(value) ?? clean(value);
  if (type === 'datetime') return formatDateTime(value, language) ?? '';
  return clean(value);
}

/** Lignes du tableau : valeurs brutes de chaque colonne (déjà traduites pour les libellés). */
function buildRows(rows, columns, labels) {
  return rows.map((row) => Object.fromEntries(columns.map((column) => [column.key, column.value(row, labels) ?? null])));
}

/**
 * Contenu commun aux deux formats.
 * @param {{ module: string, language: 'fr'|'en', columns: object[], rows: object[], summary: [string, number][],
 *   filters: string[], generatedAt: Date, generatedBy?: string }} input
 */
function prepare({ module, language, columns, rows, summary, filters, generatedAt, generatedBy }) {
  const L = EXPORT_LABELS[language] ?? EXPORT_LABELS.fr;
  return {
    L,
    language,
    title: L.modules[module],
    headers: columns.map((column) => L.columns[module][column.key]),
    columns,
    values: buildRows(rows, columns, L),
    summary: summary.map(([key, value]) => [L.summary[module][key] ?? key, value]),
    filters,
    generated: [fill(L.generated, { date: formatDateTime(generatedAt, language) }), generatedBy ? fill(L.generatedBy, { name: generatedBy }) : null]
      .filter(Boolean)
      .join(' '),
    generatedAt,
    generatedBy,
  };
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/** PDF de l'export (Buffer). */
async function renderPdf(input) {
  const doc = prepare(input);
  const { L, language } = doc;
  const pdf = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: MARGIN,
    bufferPages: true,
    info: { Title: `${doc.title} - ${formatDateTime(doc.generatedAt, language)}`, Author: L.company, Creator: 'FORTRANS Logistics' },
  });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const write = (text, x, y, options = {}) => pdf.text(clean(text), x, y, { lineBreak: true, ...options });
  const bottomLimit = PAGE.height - MARGIN.bottom - FOOTER_HEIGHT;

  // Largeurs : proportionnelles au poids de chaque colonne, total = largeur utile.
  const totalWeight = doc.columns.reduce((sum, column) => sum + column.weight, 0);
  let cursorX = MARGIN.left;
  const layout = doc.columns.map((column) => {
    const width = (column.weight / totalWeight) * CONTENT_WIDTH;
    const placed = { ...column, x: cursorX, width };
    cursorX += width;
    return placed;
  });
  const fontOf = (type, bold = false) => (type === 'mono' ? (bold ? 'Courier-Bold' : 'Courier') : bold ? 'Helvetica-Bold' : 'Helvetica');
  const cells = doc.values.map((values) => layout.map((column) => formatCell(values[column.key], column.type, language)));

  function firstHeader() {
    pdf.font('Helvetica-Bold').fontSize(14).fillColor(COLORS.ink);
    write(L.company, MARGIN.left, MARGIN.top, { width: 360 });
    pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
    write(L.tagline, MARGIN.left, MARGIN.top + 18, { width: 360 });
    write(doc.generated, MARGIN.left + 360, MARGIN.top + 3, { width: CONTENT_WIDTH - 360, align: 'right' });
    pdf.font('Helvetica-Bold').fontSize(20).fillColor(COLORS.ink);
    write(doc.title, MARGIN.left, MARGIN.top + 40, { width: CONTENT_WIDTH });
    return MARGIN.top + 70;
  }
  function compactHeader() {
    pdf.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.ink);
    write(`${L.company} - ${doc.title}`, MARGIN.left, MARGIN.top, { width: 420 });
    pdf.font('Helvetica').fontSize(8).fillColor(COLORS.muted);
    write(doc.generated, MARGIN.left + 420, MARGIN.top + 1, { width: CONTENT_WIDTH - 420, align: 'right' });
    pdf.moveTo(MARGIN.left, MARGIN.top + 15).lineTo(MARGIN.left + CONTENT_WIDTH, MARGIN.top + 15).lineWidth(0.8).strokeColor(COLORS.line).stroke();
    return MARGIN.top + 24;
  }
  function sectionTitle(text, top) {
    pdf.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.muted);
    write(text.toUpperCase(), MARGIN.left, top, { width: CONTENT_WIDTH, characterSpacing: 0.6 });
    return top + 13;
  }
  function drawFilters(top) {
    let y = sectionTitle(L.filtersTitle, top);
    pdf.font('Helvetica').fontSize(8.5).fillColor(COLORS.ink);
    const text = doc.filters.length ? doc.filters.join('   |   ') : L.noFilter;
    write(text, MARGIN.left, y, { width: CONTENT_WIDTH });
    y += pdf.heightOfString(clean(text), { width: CONTENT_WIDTH });
    return y + 10;
  }
  function drawSummary(top) {
    if (doc.summary.length === 0) return top;
    const y = sectionTitle(L.summaryTitle, top);
    const gap = 8;
    const width = (CONTENT_WIDTH - gap * (doc.summary.length - 1)) / doc.summary.length;
    doc.summary.forEach(([label, value], index) => {
      const x = MARGIN.left + index * (width + gap);
      pdf.roundedRect(x, y, width, 40, 4).fill(COLORS.soft);
      pdf.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
      write(label, x + 7, y + 6, { width: width - 14, lineBreak: false, ellipsis: true });
      pdf.font('Helvetica-Bold').fontSize(13).fillColor(COLORS.ink);
      write(formatCell(value, 'number', language) || L.none, x + 7, y + 18, { width: width - 14, lineBreak: false });
    });
    return y + 40 + 14;
  }

  function cellHeight(text, column) {
    pdf.font(fontOf(column.type)).fontSize(FONT_SIZE);
    const max = MAX_CELL_LINES * pdf.currentLineHeight(true);
    return Math.min(pdf.heightOfString(text || ' ', { width: column.width - 2 * CELL_PADDING }), max);
  }
  const headerHeight = (() => {
    pdf.font('Helvetica-Bold').fontSize(7);
    return Math.max(...layout.map((column, index) => pdf.heightOfString(clean(doc.headers[index]), { width: column.width - 2 * CELL_PADDING }))) + 2 * CELL_PADDING;
  })();
  function drawTableHeader(top) {
    pdf.rect(MARGIN.left, top, CONTENT_WIDTH, headerHeight).fill(COLORS.header);
    pdf.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff');
    layout.forEach((column, index) =>
      write(doc.headers[index], column.x + CELL_PADDING, top + CELL_PADDING, { width: column.width - 2 * CELL_PADDING, align: column.type === 'number' ? 'right' : 'left' })
    );
    return top + headerHeight;
  }
  function drawRow(values, top, height, striped) {
    if (striped) pdf.rect(MARGIN.left, top, CONTENT_WIDTH, height).fill(COLORS.soft);
    layout.forEach((column, index) => {
      pdf.font(fontOf(column.type)).fontSize(FONT_SIZE).fillColor(COLORS.ink);
      const max = MAX_CELL_LINES * pdf.currentLineHeight(true);
      write(values[index], column.x + CELL_PADDING, top + CELL_PADDING, {
        width: column.width - 2 * CELL_PADDING,
        height: max,
        ellipsis: true,
        align: column.type === 'number' ? 'right' : 'left',
      });
    });
    pdf.moveTo(MARGIN.left, top + height).lineTo(MARGIN.left + CONTENT_WIDTH, top + height).lineWidth(0.4).strokeColor(COLORS.line).stroke();
  }

  let y = firstHeader();
  y = drawFilters(y);
  y = drawSummary(y);
  y = sectionTitle(fill(L.rowsTitle, { count: formatCell(cells.length, 'number', language) }), y) + 2;

  if (cells.length === 0) {
    pdf.font('Helvetica').fontSize(9.5).fillColor(COLORS.muted);
    write(L.noRow, MARGIN.left, y, { width: CONTENT_WIDTH });
  } else {
    y = drawTableHeader(y);
    cells.forEach((values, index) => {
      const height = Math.max(...layout.map((column, position) => cellHeight(values[position], column))) + 2 * CELL_PADDING;
      if (y + height > bottomLimit) {
        pdf.addPage();
        y = drawTableHeader(compactHeader());
      }
      drawRow(values, y, height, index % 2 === 1);
      y += height;
    });
  }

  // Pied de chaque page : origine du document et pagination.
  const { start, count } = pdf.bufferedPageRange();
  for (let page = start; page < start + count; page += 1) {
    pdf.switchToPage(page);
    pdf.page.margins.bottom = 0;
    const top = PAGE.height - MARGIN.bottom - 12;
    pdf.moveTo(MARGIN.left, top - 6).lineTo(MARGIN.left + CONTENT_WIDTH, top - 6).lineWidth(0.5).strokeColor(COLORS.line).stroke();
    pdf.font('Helvetica').fontSize(7).fillColor(COLORS.muted);
    write(L.footer, MARGIN.left, top, { width: CONTENT_WIDTH - 90, lineBreak: false });
    write(fill(L.page, { page: page - start + 1, pages: count }), MARGIN.left + CONTENT_WIDTH - 90, top, { width: 90, align: 'right', lineBreak: false });
  }

  pdf.end();
  return finished;
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

/** Heure murale de Douala d'un instant, en Date « UTC » (Excel ne connaît pas les fuseaux). */
function doualaWallClock(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)));
}

/** Valeur d'une cellule Excel : nombre et date restent exploitables (tri, calcul). */
function excelValue(value, type) {
  if (value === null || value === undefined || value === '') return null;
  if (type === 'number') {
    const number = Number(value);
    return Number.isFinite(number) ? number : String(value);
  }
  if (type === 'date') {
    const match = String(value).match(DAY);
    return match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : String(value);
  }
  if (type === 'datetime') return doualaWallClock(value);
  return String(value);
}

const NUMBER_FORMATS = { date: 'dd/mm/yyyy', datetime: 'dd/mm/yyyy hh:mm', number: '#,##0.##' };

/** Classeur Excel de l'export (Buffer) : la feuille des données et une feuille « Informations ». */
async function renderXlsx(input) {
  const doc = prepare(input);
  const { L } = doc;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FORTRANS Logistics';
  workbook.created = new Date(doc.generatedAt);

  // Nom de feuille : 31 caractères, sans / \ ? * [ ] :
  const sheet = workbook.addWorksheet(doc.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = doc.columns.map((column, index) => ({
    header: doc.headers[index],
    key: column.key,
    width: Math.round(Math.max(10, column.weight * 14)),
    style: NUMBER_FORMATS[column.type] ? { numFmt: NUMBER_FORMATS[column.type] } : {},
  }));
  doc.values.forEach((values) => sheet.addRow(Object.fromEntries(doc.columns.map((column) => [column.key, excelValue(values[column.key], column.type)]))));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  header.alignment = { vertical: 'middle', wrapText: true };
  if (doc.columns.length) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: doc.columns.length } };

  const info = workbook.addWorksheet(L.sheetInfo);
  info.columns = [{ width: 28 }, { width: 70 }];
  [
    [L.infoRows.module, doc.title],
    [L.infoRows.generated, formatDateTime(doc.generatedAt, doc.language)],
    ...(doc.generatedBy ? [[L.infoRows.by, doc.generatedBy]] : []),
    [L.infoRows.filters, doc.filters.length ? doc.filters.join(' | ') : L.noFilter],
    [L.infoRows.rows, doc.values.length],
    [],
    [L.summaryTitle],
    ...doc.summary.map(([label, value]) => [label, value ?? L.none]),
  ].forEach((row) => info.addRow(row));
  info.getColumn(1).font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

module.exports = { renderPdf, renderXlsx, formatCell, excelValue, buildRows, formatDay };
