/**
 * Lecture d'un document de booking (Excel « GESTION DES BOOKING » ou PDF généré) pour
 * pré-remplir le formulaire de création. **Aucune écriture en base** : le document est lu,
 * ses valeurs sont contrôlées, le client est rapproché d'un client existant ; l'utilisateur
 * vérifie, complète et valide ensuite le formulaire (création par POST /bookings).
 *
 * L'Excel réutilise la lecture de l'import existant (excelImportService) : même reconnaissance
 * des en-têtes, mêmes formats de dates, de numéros et de types de conteneurs.
 */
const excel = require('./excelImportService');
const clientModel = require('../models/clientModel');
const bookingModel = require('../models/bookingModel');
const { extractPdfLines } = require('../utils/pdfText');
const { BOOKING_NUMBER_PATTERN, PLANNED_QUANTITY_MAX } = require('../constants/bookings');

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_SIGNATURE = Buffer.from('%PDF-');

// Champs du formulaire de création, dans son ordre ; tous obligatoires à la validation.
const FIELDS = ['booking_number', 'shipping_company', 'client_id', 'start_date', 'end_date', 'planned_quantity'];
const FIELD_LABELS = {
  booking_number: 'N° de booking',
  shipping_company: 'Compagnie maritime',
  client_id: 'Client',
  start_date: 'Date de début',
  end_date: 'Date de fin',
  planned_quantity: 'Conteneurs prévus',
};

class DocumentError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

// ---------------------------------------------------------------------------
// Valeurs : contrôle avant de les proposer (jamais une valeur que le serveur refuserait)
// ---------------------------------------------------------------------------

function cleanBookingNumber(value) {
  const number = excel.normalizeBookingNumber(value);
  return number && BOOKING_NUMBER_PATTERN.test(number) && /\d/.test(number) ? number : null;
}

function cleanCompany(value) {
  const text = excel.cleanText(value);
  return text && text.length >= 2 && text.length <= 100 ? text : null;
}

function cleanQuantity(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= PLANNED_QUANTITY_MAX ? number : null;
}

/** Valeur la plus fréquente (première rencontrée en cas d'égalité). */
function mostFrequent(values) {
  const counts = new Map();
  values.filter(Boolean).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  let best = null;
  counts.forEach((count, value) => {
    if (best === null || count > counts.get(best)) best = value;
  });
  return best;
}

// ---------------------------------------------------------------------------
// Excel : bloc récapitulatif (au-dessus du tableau) + tableau des conteneurs
// ---------------------------------------------------------------------------

// Libellés du récapitulatif (« N° BOOKING : », « DATE DE FIN : »…), normalisés comme les en-têtes.
const SUMMARY_LABELS = {
  booking_number: ['NBOOKING', 'BOOKING', 'NUMEROBOOKING', 'NUMERODEBOOKING'],
  shipping_company: ['COMPAGNIEMARITIME', 'COMPAGNIE'],
  client: ['CLIENT', 'CLIENTS'],
  start_date: ['DATE', 'DATEDEBUT', 'DATEDEDEBUT'],
  end_date: ['DATEDEFIN', 'DATEFIN'],
};
const QUANTITY_HEADER = 'QTEBK';
const TYPE_HEADERS = ['COTENEUR', 'CONTENEUR', 'CONTENEURS', 'TYPE', 'TYPETC'];
const SUMMARY_SEARCH_ROWS = 30;

/** Première valeur non vide à droite d'un libellé, avant le tableau des quantités. */
function valueRightOf(row, column, stopColumn) {
  for (let col = column + 1; col < stopColumn; col += 1) {
    const value = excel.cellValue(row.getCell(col).value);
    if (value instanceof Date || excel.cleanText(value) !== null) return value;
  }
  return null;
}

/** Récapitulatif d'une feuille : libellés à gauche, quantités par type à droite (QTE_BK). */
function readSummary(worksheet, lastRow) {
  const summary = {};
  let quantity = { column: null, typeColumn: null, row: null };

  for (let rowNumber = 1; rowNumber <= lastRow; rowNumber += 1) {
    worksheet.getRow(rowNumber).eachCell((cell, column) => {
      if (excel.headerKey(cell.value) === QUANTITY_HEADER && quantity.column === null) {
        quantity = { column, row: rowNumber, typeColumn: null };
        worksheet.getRow(rowNumber).eachCell((other, otherColumn) => {
          if (otherColumn < column && TYPE_HEADERS.includes(excel.headerKey(other.value))) quantity.typeColumn = otherColumn;
        });
      }
    });
  }
  const stopColumn = quantity.typeColumn ?? quantity.column ?? Number.MAX_SAFE_INTEGER;

  for (let rowNumber = 1; rowNumber <= lastRow; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    row.eachCell((cell, column) => {
      if (column >= stopColumn) return;
      // Un libellé du récapitulatif contient « : » (« DATE : ») ; un en-tête de tableau non. La
      // valeur suit dans la même cellule (« N° BOOKING : ZU1 ») ou dans une cellule à droite.
      const content = excel.cellValue(cell.value);
      if (typeof content !== 'string' || !content.includes(':')) return;
      const [label, ...rest] = content.split(':');
      const key = excel.headerKey(label);
      const field = Object.keys(SUMMARY_LABELS).find((name) => SUMMARY_LABELS[name].includes(key));
      if (!field || summary[field] !== undefined) return;
      const inline = excel.cleanText(rest.join(':'));
      const value = inline ?? valueRightOf(row, column, stopColumn);
      if (value !== null) summary[field] = value;
    });
  }

  if (quantity.column !== null) {
    let total = 0;
    let found = false;
    for (let rowNumber = quantity.row + 1; rowNumber <= lastRow; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const type = quantity.typeColumn ? excel.parseContainerType(excel.cellValue(row.getCell(quantity.typeColumn).value)) : 'inconnu';
      const value = excel.cellValue(row.getCell(quantity.column).value);
      if (!type) continue;
      if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
        total += value;
        found = true;
      }
    }
    if (found && total > 0) summary.planned_quantity = total;
  }
  return summary;
}

async function readExcel(buffer) {
  const workbook = await excel.loadWorkbook(buffer);
  const header = excel.findHeader(workbook);
  const worksheet = header?.worksheet ?? workbook.worksheets[0];
  if (!worksheet) throw new DocumentError('Ce classeur ne contient aucune feuille.');

  const summary = readSummary(worksheet, header ? header.headerRow - 1 : Math.min(worksheet.rowCount, SUMMARY_SEARCH_ROWS));
  const warnings = [];

  // Tableau des conteneurs (même lecture que l'import) : les lignes inexploitables sont ignorées.
  let rows = [];
  if (header) {
    rows = excel
      .extractRows(header.worksheet, header.headerRow, header.columns)
      .rows.map((raw) => {
        try {
          return excel.parseRow(raw);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  const summaryNumber = cleanBookingNumber(summary.booking_number);
  const numbers = [...new Set(rows.map((row) => row.bookingNumber))];
  const bookingNumber = summaryNumber ?? (numbers.length > 0 ? cleanBookingNumber(mostFrequent(rows.map((row) => row.bookingNumber))) : null);
  if (numbers.length > 1) {
    warnings.push(
      `Le fichier contient ${numbers.length} bookings : seul « ${bookingNumber} » est repris. Pour tous les enregistrer, utilisez la page Import de fichiers.`
    );
  }
  // Le récapitulatif ne vaut que pour son propre numéro : sans numéro, il n'est repris que si le
  // tableau ne concerne qu'un booking (sinon ses dates et son QTE_BK seraient attribués au hasard).
  const fromSummary = summaryNumber !== null || numbers.length <= 1 ? summary : {};
  if (fromSummary !== summary && Object.keys(summary).length > 0) {
    warnings.push('Le récapitulatif du fichier n’indique pas de numéro de booking : ses dates et quantités ne sont pas reprises.');
  }
  const own = bookingNumber ? rows.filter((row) => row.bookingNumber === bookingNumber) : rows;
  const dates = own.map((row) => row.date).sort();

  return {
    source: 'excel',
    values: {
      booking_number: bookingNumber,
      shipping_company: cleanCompany(fromSummary.shipping_company) ?? cleanCompany(mostFrequent(own.map((row) => row.shippingCompany))),
      start_date: excel.parseDate(fromSummary.start_date) ?? dates[0] ?? null,
      end_date: excel.parseDate(fromSummary.end_date),
      planned_quantity: cleanQuantity(fromSummary.planned_quantity),
    },
    clientNames: [excel.cleanText(fromSummary.client), mostFrequent(own.map((row) => row.clientName))].filter(Boolean),
    containersListed: own.length,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// PDF généré : lecture par libellés (pas de mise en page propre à une compagnie)
// ---------------------------------------------------------------------------

// Compagnies reconnues dans le texte, en plus de celles déjà enregistrées (orthographe gardée).
const KNOWN_CARRIERS = [
  ['MAERSK', /\bMAERSK\b/],
  ['MSC', /\bMSC\b|MEDITERRANEAN SHIPPING/],
  ['CMA CGM', /\bCMA[\s-]?CGM\b/],
  ['HAPAG-LLOYD', /\bHAPAG[\s-]?LLOYD\b/],
  ['COSCO', /\bCOSCO\b/],
  ['EVERGREEN', /\bEVERGREEN\b/],
  ['YANG MING', /\bYANG[\s-]?MING\b/],
  ['ONE', /OCEAN NETWORK EXPRESS/],
  ['ZIM', /\bZIM\b/],
  ['PIL', /PACIFIC INTERNATIONAL LINES/],
  ['HMM', /\bHMM\b|HYUNDAI MERCHANT MARINE/],
  ['OOCL', /\bOOCL\b/],
  ['GRIMALDI', /\bGRIMALDI\b/],
  ['ARKAS', /\bARKAS\b/],
];

const MONTHS = {
  JAN: 1, JANV: 1, JANVIER: 1, JANUARY: 1,
  FEB: 2, FEV: 2, FEVR: 2, FEVRIER: 2, FEBRUARY: 2,
  MAR: 3, MARS: 3, MARCH: 3,
  APR: 4, AVR: 4, AVRIL: 4, APRIL: 4,
  MAY: 5, MAI: 5,
  JUN: 6, JUIN: 6, JUNE: 6,
  JUL: 7, JUIL: 7, JUILLET: 7, JULY: 7,
  AUG: 8, AOU: 8, AOUT: 8, AUGUST: 8,
  SEP: 9, SEPT: 9, SEPTEMBRE: 9, SEPTEMBER: 9,
  OCT: 10, OCTOBRE: 10, OCTOBER: 10,
  NOV: 11, NOVEMBRE: 11, NOVEMBER: 11,
  DEC: 12, DECEMBRE: 12, DECEMBER: 12,
};

const pad = (number) => String(number).padStart(2, '0');
function isoDate(year, month, day) {
  const full = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(full, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? `${full}-${pad(month)}-${pad(day)}` : null;
}

const plain = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Première date d'un texte : 31/10/2026, 31-10-2026, 31.10.26, 2026-10-31, 31 OCT 2026, 31-Oct-2026. */
function findDate(text) {
  const source = plain(text);
  const patterns = [
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/, (m) => isoDate(+m[1], +m[2], +m[3])],
    // Jour avant le mois (usage du Cameroun et des documents maritimes européens).
    [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/, (m) => isoDate(+m[3], +m[2], +m[1])],
    [/\b(\d{1,2})[\s-]+([A-Z]{3,9})\.?[\s-]+(\d{4})\b/, (m) => (MONTHS[m[2]] ? isoDate(+m[3], MONTHS[m[2]], +m[1]) : null)],
  ];
  let best = null;
  patterns.forEach(([pattern, convert]) => {
    const match = pattern.exec(source);
    if (!match) return;
    const value = convert(match);
    if (value && (best === null || match.index < best.index)) best = { index: match.index, value };
  });
  return best?.value ?? null;
}

// Libellés (texte sans accents, en majuscules) ; la valeur suit sur la même ligne, sinon sur la
// ligne suivante (mise en page en colonnes).
const LABELS = {
  booking_number: /\b(?:BOOKING|BKG|RESERVATION)\b(?:\s*(?:NO\b\.?|N°|Nº|NR\b\.?|NUMBER|NUMERO|REF(?:ERENCE)?\b\.?|#))?\s*[:#.]?\s*/,
  start_date: /\b(?:BOOKING DATE|DATE OF BOOKING|DATE DE (?:LA )?RESERVATION|ISSUE DATE|DATE D.EMISSION|ETD|ESTIMATED TIME OF DEPARTURE|DEPARTURE DATE|SAILING DATE|DATE DE DEPART|DATE DE DEBUT|START DATE)\b\s*[:.]?/,
  end_date: /\b(?:EXPIRY DATE|EXPIRATION|VALID(?:ITY)? (?:UNTIL|TILL)|VALIDITE|LAST FREE DAY|CUT[\s-]?OFF|CLOSING DATE|DATE LIMITE|DATE DE FIN|END DATE)\b\s*[:.]?/,
  quantity: /\b(?:QUANTITY|QTY|QUANTITE|NOMBRE DE CONTENEURS|NUMBER OF CONTAINERS|NO\.? OF CONTAINERS|QTE[\s_]?BK)\b\s*[:.]?\s*/,
  client: /\b(?:SHIPPER|CUSTOMER|CLIENT|BOOKING PARTY|BOOKED BY|CHARGEUR|EXPEDITEUR)\b\s*(?:NAME|NOM)?\s*[:.]?\s*/,
};
// Mots qui suivent parfois « BOOKING » sans être un numéro.
const NOT_A_NUMBER = new Set(['CONFIRMATION', 'DATE', 'PARTY', 'REQUEST', 'NUMBER', 'REFERENCE', 'AMENDMENT', 'OFFICE', 'PAGE']);
// « 2 x 40' HC », « 3X20DV », « 5 × 40 ft » : nombre de conteneurs par ligne d'équipement.
const EQUIPMENT = /\b(\d{1,4})\s*[X×]\s*(?:20|40|45)\s*(?:'|’|FT|PIEDS)?\s*(?:HC|HQ|DV|GP|ST|DC|RF|OT|FR)?\b/g;

/**
 * Valeur d'un libellé : lue dans le texte qui le suit sur sa ligne, sinon au début de la ligne
 * suivante. `read(texte)` renvoie la valeur ou null.
 */
function afterLabel(lines, pattern, read) {
  for (let index = 0; index < lines.length; index += 1) {
    const line = plain(lines[index]);
    const match = pattern.exec(line);
    if (!match) continue;
    const sameLine = read(line.slice(match.index + match[0].length).trim());
    if (sameLine) return sameLine;
    if (index + 1 < lines.length) {
      const next = read(plain(lines[index + 1]).trim());
      if (next) return next;
    }
  }
  return null;
}

/**
 * Valeurs lues dans le texte d'un PDF généré. Fonction pure (testée sans PDF).
 * @param {string[]} lines
 * @param {{ companies?: string[] }} [context] - Compagnies déjà enregistrées.
 */
function parseBookingText(lines, { companies = [] } = {}) {
  const text = plain(lines.join('\n'));

  const bookingNumber = afterLabel(lines, LABELS.booking_number, (rest) => {
    const candidate = /^([A-Z0-9][A-Z0-9/-]{3,49})(?![A-Z0-9/-])/.exec(rest)?.[1];
    return candidate && !NOT_A_NUMBER.has(candidate) ? cleanBookingNumber(candidate) : null;
  });

  // Compagnie : d'abord l'orthographe déjà enregistrée, puis les grandes compagnies connues.
  const known = companies.find((company) => new RegExp(`\\b${plain(company).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
  const carrier = known ?? KNOWN_CARRIERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;

  const startDate = afterLabel(lines, LABELS.start_date, findDate);
  const endDate = afterLabel(lines, LABELS.end_date, findDate);

  let plannedQuantity = afterLabel(lines, LABELS.quantity, (rest) => cleanQuantity(/^(\d{1,4})\b/.exec(rest)?.[1]));
  if (!plannedQuantity) {
    const counts = [...new Set(lines.map(plain))].flatMap((line) => [...line.matchAll(EQUIPMENT)].map((m) => Number(m[1])));
    plannedQuantity = cleanQuantity(counts.reduce((sum, count) => sum + count, 0));
  }

  const clientName = afterLabel(lines, LABELS.client, (rest) => {
    const value = rest.replace(/^[:.\s]+/, '').trim();
    return value.length >= 2 ? value : null;
  });

  return {
    booking_number: bookingNumber,
    shipping_company: carrier,
    start_date: startDate,
    end_date: endDate,
    planned_quantity: plannedQuantity,
    clientName,
  };
}

async function readPdf(buffer) {
  const lines = await extractPdfLines(buffer);
  const companies = await bookingModel.listShippingCompanies();
  const { clientName, ...values } = parseBookingText(lines, { companies });
  return {
    source: 'pdf',
    values,
    clientNames: clientName ? [clientName] : [],
    containersListed: 0,
    // Le texte d'un PDF n'a pas de structure fixe : on le recherche aussi en entier pour le client.
    text: plain(lines.join(' ')),
    warnings: [],
  };
}

// ---------------------------------------------------------------------------
// Résultat commun : client rapproché, booking existant, manquants
// ---------------------------------------------------------------------------

/** Client existant dont le nom correspond (sans casse ni accents), sinon contenu dans le texte. */
function matchClient(clients, names, text) {
  const byKey = new Map(clients.map((client) => [excel.nameKey(client.name), client]));
  for (const name of names) {
    const exact = byKey.get(excel.nameKey(name));
    if (exact) return { client: exact, sure: true };
    const partial = clients.filter((client) => client.name.length >= 4 && plain(name).includes(plain(client.name)));
    if (partial.length === 1) return { client: partial[0], sure: false };
  }
  if (text) {
    const found = clients.filter((client) => client.name.length >= 4 && new RegExp(`\\b${plain(client.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
    if (found.length === 1) return { client: found[0], sure: false };
  }
  return null;
}

/**
 * Lit un document de booking et propose les valeurs du formulaire de création.
 * @param {{ buffer: Buffer, originalname: string }} file
 * @returns {Promise<{ source: 'excel'|'pdf', file: string, fields: Object, client: Object|null,
 *   missing: { field: string, label: string }[], warnings: string[], existing_booking: Object|null,
 *   containers_listed: number }>}
 */
async function extractBookingDocument({ buffer, originalname }) {
  let read;
  if (buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) read = await readPdf(buffer);
  else if (buffer.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE)) read = await readExcel(buffer);
  else throw new DocumentError('Document non reconnu : envoyez un classeur Excel (.xlsx) ou un PDF.');

  const fields = {};
  Object.entries(read.values).forEach(([field, value]) => {
    if (value !== null && value !== undefined) fields[field] = value;
  });
  const warnings = [...read.warnings];

  if (fields.start_date && fields.end_date && fields.end_date < fields.start_date) {
    warnings.push('La date de fin lue est antérieure à la date de début : elle n’est pas reprise.');
    delete fields.end_date;
  }

  // Client : rapproché d'un client existant ; sinon, son nom est signalé (à choisir ou créer).
  let client = null;
  if (read.clientNames.length > 0 || read.text) {
    const match = matchClient(await clientModel.findAll(), read.clientNames, read.text);
    if (match) {
      fields.client_id = match.client.id;
      client = { id: match.client.id, name: match.client.name, code: match.client.code ?? null, sure: match.sure };
    } else if (read.clientNames[0]) {
      client = { id: null, name: read.clientNames[0], code: null, sure: false };
      warnings.push(`Client « ${read.clientNames[0]} » introuvable parmi les clients : choisissez-le ou créez-le.`);
    }
  }

  // Booking déjà enregistré sous ce numéro (supprimés compris : le numéro reste réservé).
  let existing = null;
  if (fields.booking_number) {
    const found = await bookingModel.findByBookingNumber(fields.booking_number);
    if (found) {
      existing = { id: found.id, booking_number: found.booking_number, deleted: Boolean(found.deleted_at) };
      warnings.push(
        found.deleted_at
          ? `Le numéro « ${found.booking_number} » appartient à un booking supprimé : il ne peut pas être réutilisé.`
          : `Le booking « ${found.booking_number} » est déjà enregistré.`
      );
    }
  }

  if (read.containersListed > 0 && !fields.planned_quantity) {
    warnings.push(
      `${read.containersListed} conteneur${read.containersListed > 1 ? 's sont listés' : ' est listé'} dans le document, mais le nombre prévu (QTE_BK) n’y figure pas : renseignez-le.`
    );
  }

  return {
    source: read.source,
    file: originalname,
    fields,
    client,
    missing: FIELDS.filter((field) => !(field in fields)).map((field) => ({ field, label: FIELD_LABELS[field] })),
    warnings,
    existing_booking: existing,
    containers_listed: read.containersListed,
  };
}

module.exports = { extractBookingDocument, parseBookingText, findDate, matchClient, readSummary, DocumentError };
