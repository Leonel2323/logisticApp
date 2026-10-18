jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/clientModel', () => ({ findAll: jest.fn() }));
jest.mock('../../models/bookingModel', () => ({ findByBookingNumber: jest.fn(), listShippingCompanies: jest.fn() }));
jest.mock('../../utils/pdfText', () => ({ extractPdfLines: jest.fn() }));

const ExcelJS = require('exceljs');
const clientModel = require('../../models/clientModel');
const bookingModel = require('../../models/bookingModel');
const { extractPdfLines } = require('../../utils/pdfText');
const { extractBookingDocument, parseBookingText, findDate } = require('../bookingDocumentService');

const CLIENTS = [
  { id: 5, name: 'SOCAMAR TRANSIT SARL', code: 'CLI0005' },
  { id: 6, name: 'Pullman', code: 'CLI0006' },
];

beforeEach(() => {
  jest.clearAllMocks();
  clientModel.findAll.mockResolvedValue(CLIENTS);
  bookingModel.findByBookingNumber.mockResolvedValue(undefined);
  bookingModel.listShippingCompanies.mockResolvedValue(['CMA CGM', 'MAERSK', 'YANG MING']);
});

/**
 * Classeur au modèle « GESTION DES BOOKING » : récapitulatif (libellés en B, valeurs en C,
 * quantités par type en E–H à partir de la ligne 6), puis tableau des conteneurs en ligne 15.
 */
async function workbook({ summary = {}, quantities = { '40FT': 10, '20FT': 11, '10FT': 2 }, rows = [], inline = false } = {}) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('BOOKING');
  sheet.getRow(1).getCell(2).value = 'SOBRO SARL';
  sheet.getRow(6).values = ['GESTION DES BOOKING', null, null, null, 'COTENEUR', 'QTE_BK', 'QTE_ENL', 'SOLDE'];
  const labels = [
    [8, 'N° BOOKING : ', summary.booking_number],
    [9, 'COMPAGNIE MARITIME : ', summary.shipping_company],
    [10, 'DATE : ', summary.start_date],
    [11, 'DATE_JOUR : ', summary.today],
    [12, 'DATE DE FIN : ', summary.end_date],
  ];
  labels.forEach(([row, label, value]) => {
    if (inline && value) sheet.getRow(row).getCell(2).value = `${label}${value}`;
    else {
      sheet.getRow(row).getCell(2).value = label;
      if (value !== undefined) sheet.getRow(row).getCell(3).value = value;
    }
  });
  Object.entries(quantities).forEach(([type, qty], index) => {
    sheet.getRow(8 + index).getCell(5).value = type;
    sheet.getRow(8 + index).getCell(6).value = qty;
  });
  sheet.getRow(15).values = ['DATE', 'HEURE', 'N°TC', 'MARCHANDISES', 'TYPE TC', 'N° BOOKING', 'COMPAGNIE', 'ETAT (P/V)', 'CLIENTS', 'CONTACT_TEL', 'IM_TRAC', 'IM_REMORQUE', 'IN'];
  rows.forEach((row, index) => {
    sheet.getRow(16 + index).values = [row.date ?? '05/10/2026', '08:00', row.tc ?? `MSCU00000${index}`, 'CACAO', row.type ?? '40FT', row.booking, row.company ?? 'MAERSK', 'P', row.client ?? 'SOCAMAR TRANSIT SARL', '', '', '', 1];
  });
  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), originalname: 'booking.xlsx' };
}

describe('Excel — récapitulatif et tableau', () => {
  it('reads the summary block: number, company, dates and QTE_BK total, with the client of the rows', async () => {
    const file = await workbook({
      summary: { booking_number: 'zu1400003', shipping_company: 'MAERSK', start_date: '01/10/2026', end_date: '31/10/2026' },
      rows: [{ booking: 'ZU1400003' }, { booking: 'ZU1400003', type: '20FT' }],
    });

    const result = await extractBookingDocument(file);

    expect(result).toMatchObject({
      source: 'excel',
      file: 'booking.xlsx',
      fields: { booking_number: 'ZU1400003', shipping_company: 'MAERSK', start_date: '2026-10-01', end_date: '2026-10-31', planned_quantity: 23, client_id: 5 },
      client: { id: 5, name: 'SOCAMAR TRANSIT SARL', sure: true },
      missing: [],
      warnings: [],
      containers_listed: 2,
    });
  });

  it('reads a value written in the same cell as its label', async () => {
    const file = await workbook({ inline: true, summary: { booking_number: 'BK-2026/14', end_date: '15/11/2026' } });

    const { fields } = await extractBookingDocument(file);

    expect(fields).toMatchObject({ booking_number: 'BK-2026/14', end_date: '2026-11-15' });
  });

  it('falls back on the rows when the summary is empty, never inventing the end date nor the planned number', async () => {
    const file = await workbook({ quantities: {}, rows: [{ booking: 'ZU1400003', date: '03/10/2026' }, { booking: 'ZU1400003', date: '01/10/2026' }] });

    const result = await extractBookingDocument(file);

    expect(result.fields).toEqual({ booking_number: 'ZU1400003', shipping_company: 'MAERSK', start_date: '2026-10-01', client_id: 5 });
    expect(result.missing.map((item) => item.label)).toEqual(['Date de fin', 'Conteneurs prévus']);
    expect(result.warnings).toContain('2 conteneurs sont listés dans le document, mais le nombre prévu (QTE_BK) n’y figure pas : renseignez-le.');
  });

  it('keeps one booking of a multi-booking file and points to the bulk import', async () => {
    const file = await workbook({ rows: [{ booking: 'ZU1' + '400003' }, { booking: 'ZU1400003' }, { booking: 'LT1400002', client: 'Pullman' }] });

    const result = await extractBookingDocument(file);

    expect(result.fields.booking_number).toBe('ZU1400003');
    expect(result.containers_listed).toBe(2);
    expect(result.warnings[0]).toBe('Le fichier contient 2 bookings : seul « ZU1400003 » est repris. Pour tous les enregistrer, utilisez la page Import de fichiers.');
  });

  it('never attributes an unnumbered summary to one of several bookings of the table (real template case)', async () => {
    const file = await workbook({ summary: { end_date: '31/10/2026' }, rows: [{ booking: 'ZU1425001' }, { booking: 'ZU1425002' }] });

    const result = await extractBookingDocument(file);

    expect(result.fields.booking_number).toBe('ZU1425001');
    expect(result.fields.planned_quantity).toBeUndefined();
    expect(result.fields.end_date).toBeUndefined();
    expect(result.warnings).toContain('Le récapitulatif du fichier n’indique pas de numéro de booking : ses dates et quantités ne sont pas reprises.');
  });

  it('flags an unknown client by name instead of guessing', async () => {
    const file = await workbook({ rows: [{ booking: 'ZU1400003', client: 'NOUVEAU CLIENT SA' }] });

    const result = await extractBookingDocument(file);

    expect(result.fields.client_id).toBeUndefined();
    expect(result.client).toEqual({ id: null, name: 'NOUVEAU CLIENT SA', code: null, sure: false });
    expect(result.missing.map((item) => item.field)).toContain('client_id');
    expect(result.warnings).toContain('Client « NOUVEAU CLIENT SA » introuvable parmi les clients : choisissez-le ou créez-le.');
  });

  it('says when the booking already exists, deleted ones included', async () => {
    bookingModel.findByBookingNumber.mockResolvedValueOnce({ id: 7, booking_number: 'ZU1400003', deleted_at: null });
    const active = await extractBookingDocument(await workbook({ summary: { booking_number: 'ZU1400003' } }));
    bookingModel.findByBookingNumber.mockResolvedValueOnce({ id: 8, booking_number: 'ZU1400003', deleted_at: '2026-01-01' });
    const deleted = await extractBookingDocument(await workbook({ summary: { booking_number: 'ZU1400003' } }));

    expect(active.existing_booking).toEqual({ id: 7, booking_number: 'ZU1400003', deleted: false });
    expect(active.warnings).toContain('Le booking « ZU1400003 » est déjà enregistré.');
    expect(deleted.warnings).toContain('Le numéro « ZU1400003 » appartient à un booking supprimé : il ne peut pas être réutilisé.');
  });

  it('drops an end date before the start date, saying so', async () => {
    const file = await workbook({ summary: { booking_number: 'ZU1400003', start_date: '10/10/2026', end_date: '01/10/2026' } });

    const result = await extractBookingDocument(file);

    expect(result.fields.end_date).toBeUndefined();
    expect(result.warnings).toContain('La date de fin lue est antérieure à la date de début : elle n’est pas reprise.');
  });

  it('never proposes a number the server would refuse', async () => {
    const file = await workbook({ summary: { booking_number: 'A' } });

    expect((await extractBookingDocument(file)).fields.booking_number).toBeUndefined();
  });
});

describe('PDF généré — lecture par libellés', () => {
  const MAERSK = [
    'MAERSK',
    'Booking Confirmation',
    'Booking No.: 254897631',
    'Shipper: SOCAMAR TRANSIT SARL, DOUALA',
    'Booking date: 01-Oct-2026',
    'Equipment 2 x 40\' HC',
    'Equipment 3 x 20\' DV',
    'Cut-off: 28/10/2026 12:00',
  ];

  it('reads number, company, dates, equipment and client', () => {
    expect(parseBookingText(MAERSK, { companies: ['MAERSK'] })).toEqual({
      booking_number: '254897631',
      shipping_company: 'MAERSK',
      start_date: '2026-10-01',
      end_date: '2026-10-28',
      planned_quantity: 5,
      clientName: 'SOCAMAR TRANSIT SARL, DOUALA',
    });
  });

  it('reads a French document, labels and values on separate lines', () => {
    const lines = ['CMA CGM', 'Numéro de réservation', 'LT1400002', 'Chargeur', 'PULLMAN', 'Date de départ : 3 novembre 2026', 'Date limite : 25 oct 2026', 'Nombre de conteneurs : 4'];

    expect(parseBookingText(lines, { companies: [] })).toMatchObject({
      booking_number: 'LT1400002',
      shipping_company: 'CMA CGM',
      start_date: '2026-11-03',
      end_date: '2026-10-25',
      planned_quantity: 4,
      clientName: 'PULLMAN',
    });
  });

  it('does not take « Booking Confirmation » for a number', () => {
    expect(parseBookingText(['BOOKING CONFIRMATION', 'Page 1'], {}).booking_number).toBeNull();
  });

  it('extracts the PDF, matches the client by its name in the text, and lists what is missing', async () => {
    extractPdfLines.mockResolvedValue(['Booking Number: MSKU7781234', 'Customer: socamar transit sarl']);

    const result = await extractBookingDocument({ buffer: Buffer.from('%PDF-1.7 ...'), originalname: 'confirmation.pdf' });

    expect(result).toMatchObject({ source: 'pdf', fields: { booking_number: 'MSKU7781234', client_id: 5 } });
    expect(result.missing.map((item) => item.field)).toEqual(['shipping_company', 'start_date', 'end_date', 'planned_quantity']);
  });

  it('refuses an unknown document type', async () => {
    await expect(extractBookingDocument({ buffer: Buffer.from('GIF89a'), originalname: 'x.pdf' })).rejects.toMatchObject({
      status: 400,
      message: 'Document non reconnu : envoyez un classeur Excel (.xlsx) ou un PDF.',
    });
  });
});

describe('findDate', () => {
  it.each([
    ['31/10/2026', '2026-10-31'],
    ['31.10.26', '2026-10-31'],
    ['2026-10-31T10:00', '2026-10-31'],
    ['ETD 5 Nov 2026', '2026-11-05'],
    ['le 1er : 03-AOÛT-2026', '2026-08-03'],
  ])('%s → %s', (text, iso) => {
    expect(findDate(text)).toBe(iso);
  });

  it('ignores an impossible date', () => {
    expect(findDate('31/02/2026')).toBeNull();
  });
});
