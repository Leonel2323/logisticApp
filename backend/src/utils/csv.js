// CSV pour Excel en français : séparateur « ; », virgule décimale, fins de ligne CRLF et
// BOM UTF-8 (sans lui, Excel lit les accents de travers).

const SEPARATOR = ';';
const BOM = '\uFEFF';

// Une cellule texte qui commence par l'un de ces caractères serait interprétée comme une
// formule par Excel (injection CSV : =HYPERLINK(…), commande…) : on la neutralise.
const FORMULA_START = /^[=+\-@\t\r]/;

/** Valeur → cellule CSV : nombre à virgule, texte échappé, formule neutralisée, vide pour null. */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value).replace('.', ',') : '';
  let text = String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {{ label: string, value: (row: any) => any }[]} columns
 * @param {any[]} rows
 * @returns {string} Document CSV complet (BOM, en-tête, une ligne par entrée).
 */
function toCsv(columns, rows) {
  const lines = [columns.map((column) => csvCell(column.label)).join(SEPARATOR)];
  rows.forEach((row) => lines.push(columns.map((column) => csvCell(column.value(row))).join(SEPARATOR)));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}

module.exports = { csvCell, toCsv };
