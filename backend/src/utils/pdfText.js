// Texte d'un PDF **généré** (confirmation de booking exportée par un logiciel), ligne par ligne.
// Un PDF scanné (image) ne contient pas de texte : il n'est pas lu (pas d'OCR).
// pdf.js (Mozilla) est un module ES : chargé à la demande depuis ce module CommonJS.
// Sécurité : aucune évaluation de code du document (isEvalSupported: false), pas de polices
// chargées, pas de requête réseau ; seules les 5 premières pages sont lues.

const MAX_PAGES = 5;
// Deux fragments dont la ligne de base diffère de moins de 3 points sont sur la même ligne.
const LINE_TOLERANCE = 3;

class PdfReadError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

let pdfjsPromise = null;
function loadPdfjs() {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

/** Fragments de texte d'une page → lignes lues de haut en bas, de gauche à droite. */
function toLines(items) {
  const rows = [];
  items
    .filter((item) => typeof item.str === 'string' && item.str.trim() !== '')
    .map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5] }))
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .forEach((item) => {
      const row = rows.find((candidate) => Math.abs(candidate.y - item.y) < LINE_TOLERANCE);
      if (row) row.items.push(item);
      else rows.push({ y: item.y, items: [item] });
    });
  return rows.map((row) =>
    row.items
      .sort((a, b) => a.x - b.x)
      .map((item) => item.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Lignes de texte d'un PDF.
 * @param {Buffer} buffer
 * @returns {Promise<string[]>}
 * @throws {PdfReadError} PDF illisible, protégé par mot de passe ou sans texte (scanné).
 */
async function extractPdfLines(buffer) {
  const pdfjs = await loadPdfjs();
  let document;
  try {
    document = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: false,
      verbosity: 0,
    }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      throw new PdfReadError('Ce PDF est protégé par un mot de passe : enregistrez-en une copie sans protection, puis réessayez.');
    }
    throw new PdfReadError('PDF illisible : vérifiez qu’il s’agit bien d’un fichier PDF.');
  }

  try {
    const lines = [];
    const pages = Math.min(document.numPages, MAX_PAGES);
    for (let number = 1; number <= pages; number += 1) {
      // eslint-disable-next-line no-await-in-loop
      const page = await document.getPage(number);
      // eslint-disable-next-line no-await-in-loop
      const content = await page.getTextContent();
      lines.push(...toLines(content.items));
    }
    if (lines.join('').replace(/\s/g, '').length < 20) {
      throw new PdfReadError(
        'Ce PDF ne contient pas de texte lisible (document scanné ou photo) : saisissez les informations à la main.'
      );
    }
    return lines;
  } finally {
    await document.destroy();
  }
}

module.exports = { extractPdfLines, toLines, PdfReadError };
