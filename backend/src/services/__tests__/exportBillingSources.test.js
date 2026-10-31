// Exports de la facturation (dossiers, factures) : filtres, synthèse et colonnes, sur des modèles simulés.
jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/billingFileModel');
jest.mock('../../models/invoiceModel');

const fileModel = require('../../models/billingFileModel');
const invoiceModel = require('../../models/invoiceModel');
const { SOURCES } = require('../exportSources');
const { EXPORT_LABELS } = require('../../locales/exports');
const { MAX_EXPORT_ROWS } = require('../../constants/exports');

const FILE_ROW = {
  number: 'DEB2600004',
  client_name: 'KREW',
  booking_number: 'ZU1400003',
  opened_on: '2026-11-10',
  lines_count: 3,
  pending_count: 1,
  actual_total: 9930593,
  status: 'facture',
  payment: { status: 'partiel', invoiced: 1000000, paid: 200000, balance: 800000, to_refund: 0 },
};
const INVOICE_ROW = {
  number: 'SPC2600001',
  kind: 'principale',
  file_number: 'DEB2600004',
  client_name: 'KREW',
  issued_on: '2026-11-12',
  gross_total: 9940218,
  net_to_pay: 8940218,
  status: 'emise',
  is_specimen: true,
};
const cells = (source, row, language = 'fr') => Object.fromEntries(source.columns({}).map((column) => [column.key, column.value(row, EXPORT_LABELS[language])]));

beforeEach(() => jest.resetAllMocks());

describe('billing_files', () => {
  const source = SOURCES.billing_files;

  it('exports the rows of the screen on one page at the ceiling, with the total of the list', async () => {
    fileModel.findPaginated.mockResolvedValue({ data: [FILE_ROW], pagination: { total: 1 }, counts: {} });
    await expect(source.load({ status: 'facture', search: 'krew' })).resolves.toEqual({ rows: [FILE_ROW], total: 1 });
    expect(fileModel.findPaginated).toHaveBeenCalledWith({ status: 'facture', search: 'krew', page: 1, limit: MAX_EXPORT_ROWS });
  });

  it('summarizes with the cards of the screen (counts by status, under the same filters)', async () => {
    fileModel.findPaginated.mockResolvedValue({ data: [], pagination: { total: 8 }, counts: { total: 8, ouvert: 5, facture: 2, annule: 1 } });
    await expect(source.summary({ search: 'krew' })).resolves.toEqual([
      ['total', 8],
      ['ouvert', 5],
      ['facture', 2],
      ['annule', 1],
    ]);
    expect(fileModel.findPaginated).toHaveBeenCalledWith({ search: 'krew', page: 1, limit: 1 });
  });

  it('writes status and payment in words, amounts as numbers, and the balance only when there is a situation', () => {
    expect(cells(source, FILE_ROW)).toMatchObject({
      number: 'DEB2600004',
      client: 'KREW',
      booking: 'ZU1400003',
      opened_on: '2026-11-10',
      lines: 3,
      pending: 1,
      actual: 9930593,
      status: 'Facturé',
      payment: 'Partiellement réglé',
      balance: 800000,
    });
    expect(cells(source, { ...FILE_ROW, status: 'ouvert', payment: { status: null, balance: 0 } })).toMatchObject({ payment: null, balance: null });
    expect(cells(source, FILE_ROW, 'en')).toMatchObject({ status: 'Invoiced', payment: 'Partly paid' });
  });

  it('has a header for every column, in both languages', () => {
    ['fr', 'en'].forEach((language) => {
      source.columns({}).forEach((column) => expect(EXPORT_LABELS[language].columns.billing_files[column.key]).toEqual(expect.any(String)));
      Object.keys({ total: 1, ouvert: 1, facture: 1, annule: 1 }).forEach((key) => expect(EXPORT_LABELS[language].summary.billing_files[key]).toEqual(expect.any(String)));
    });
  });

  it('accepts the filters of the screen and drops the rest', () => {
    const { value } = source.schema.validate({ status: 'facture', client_id: '3', search: 'x', inconnu: 'y' }, { stripUnknown: true });
    expect(value).toMatchObject({ status: 'facture', client_id: 3, search: 'x' });
    expect(value).not.toHaveProperty('inconnu');
    expect(source.schema.validate({ status: 'paye' }).error).toBeTruthy();
  });
});

describe('invoices', () => {
  const source = SOURCES.invoices;

  it('exports the rows of the screen and summarizes with its cards', async () => {
    invoiceModel.findPaginated.mockResolvedValue({ data: [INVOICE_ROW], pagination: { total: 1 }, counts: { total: 3, emise: 2, annulee: 1 } });
    await expect(source.load({ kind: 'principale' })).resolves.toEqual({ rows: [INVOICE_ROW], total: 1 });
    expect(invoiceModel.findPaginated).toHaveBeenCalledWith({ kind: 'principale', page: 1, limit: MAX_EXPORT_ROWS });
    await expect(source.summary({})).resolves.toEqual([
      ['total', 3],
      ['emise', 2],
      ['annulee', 1],
    ]);
  });

  it('writes kind, status and series in words, amounts as numbers (a negative net stays negative)', () => {
    expect(cells(source, INVOICE_ROW)).toMatchObject({
      number: 'SPC2600001',
      kind: 'Principale',
      file: 'DEB2600004',
      client: 'KREW',
      gross: 9940218,
      net_to_pay: 8940218,
      status: 'Émise',
      specimen: 'Oui',
    });
    expect(cells(source, { ...INVOICE_ROW, net_to_pay: -40375, is_specimen: false, status: 'annulee' })).toMatchObject({ net_to_pay: -40375, specimen: 'Non', status: 'Annulée' });
  });

  it('describes its filters in words in the header of the document', () => {
    expect(source.filterValues).toMatchObject({ status: 'invoiceStatus', kind: 'invoiceKind', specimen: 'specimenSeries' });
    expect(EXPORT_LABELS.fr.values.specimenSeries.true).toBe('Spécimens');
  });
});
