// Rendu réel des exports (pdfkit, exceljs) : texte lu dans le PDF généré, pagination, cellules Excel
// typées ; et les colonnes de chaque module sur des lignes de la forme renvoyée par les listes.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const path = require('path');
const { execFile } = require('child_process');
const ExcelJS = require('exceljs');
const { renderPdf, renderXlsx, formatCell, excelValue } = require('../exportRenderService');
const { SOURCES } = require('../exportSources');
const { EXPORT_LABELS } = require('../../locales/exports');

const CLI = path.join(__dirname, '../../../test/pdfTextCli.js');
const text = (buffer) =>
  new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [CLI], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr || err.message)) : resolve(JSON.parse(stdout).join('\n'))
    );
    child.stdin.end(buffer);
  });
const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\n/g) ?? []).length;

const ADMIN = { id: 1, role: 'admin', is_active: true };
const OPERATOR = { id: 3, role: 'operator', is_active: true };

// Lignes de la forme renvoyée par les listes (relevées en lecture seule sur la base).
const CONTAINER = {
  container_number: 'MSX232323', type: '20FT', state: 'VIDE', merchandise: 'DIVERS', category: 'open_top', status: 'traite',
  last_movement_type: 'OUT', last_movement_at: '2026-10-19T17:27:20.116Z', booking_number: 'ZUI232323', client_name: null,
  booking_client_name: 'BOLLORE TRANSPORT 8', consignee_name: null,
};
const input = (overrides = {}) => ({
  module: 'containers',
  language: 'fr',
  columns: SOURCES.containers.columns(ADMIN),
  rows: [CONTAINER],
  summary: [['total', 517], ['on_yard', 323]],
  filters: ['Statut : Traité'],
  generatedAt: new Date('2026-10-24T10:02:00.000Z'),
  generatedBy: 'Alice Admin',
  ...overrides,
});

describe('formatCell / excelValue', () => {
  it('formats numbers, days and instants for the PDF, in the language of the document', () => {
    expect(formatCell(1250000.5, 'number', 'fr')).toBe('1 250 000,5');
    expect(formatCell(1250000.5, 'number', 'en')).toBe('1,250,000.5');
    expect(formatCell('2026-10-14', 'date', 'en')).toBe('14/10/2026');
    expect(formatCell('2026-10-19T17:27:20.116Z', 'datetime', 'fr')).toBe('19/10/2026 18:27');
    expect(formatCell(null, 'text', 'fr')).toBe('');
  });

  it('keeps numbers and dates usable in Excel (Douala wall-clock time)', () => {
    expect(excelValue('12.5', 'number')).toBe(12.5);
    expect(excelValue('2026-10-14', 'date')).toEqual(new Date(Date.UTC(2026, 9, 14)));
    expect(excelValue('2026-10-19T17:27:20.116Z', 'datetime')).toEqual(new Date(Date.UTC(2026, 9, 19, 18, 27)));
    expect(excelValue('', 'text')).toBeNull();
  });
});

describe('module columns', () => {
  const L = EXPORT_LABELS.fr;
  const values = (module, row, user = ADMIN) => Object.fromEntries(SOURCES[module].columns(user).map((column) => [column.key, column.value(row, L)]));

  it('containers: shipper falls back to the booking client, words for codes', () => {
    expect(values('containers', CONTAINER)).toMatchObject({ shipper: 'BOLLORE TRANSPORT 8', state: 'Vide', category: 'Open top', status: 'Traité', movement: 'Sortie (OUT)' });
  });

  it('bookings: the delay only for a late booking', () => {
    expect(values('bookings', { status: 'retard', days_past_end: 5 }).delay).toBe('5 j de retard');
    expect(values('bookings', { status: 'cloture', days_past_end: 5 }).delay).toBeNull();
  });

  it('drivers and vehicles: real status, reason, assigned vehicle or driver', () => {
    expect(values('drivers', { full_name: 'Eric Tchana', status: 'inactif', status_reason: 'permis_expire', permit_status: 'expired', vehicle: null })).toMatchObject({
      status: 'Inactif',
      reason: 'Permis expiré',
      permit_status: 'Expiré',
      vehicle: null,
    });
    expect(values('vehicles', { type: 'TRACTEUR_SEMI', brand: 'Mercedes', model: 'Actros', status: 'maintenance', driver: { full_name: 'Jean Mbarga' } })).toMatchObject({
      type: 'Tracteur + semi-remorque',
      brand: 'Mercedes Actros',
      status: 'En maintenance',
      driver: 'Jean Mbarga',
    });
  });

  it('fuel: the anomalies column for managers only', () => {
    const row = { anomalies: [{ code: 'consommation_elevee' }, { code: 'prix_litre_eleve' }] };
    expect(values('fuel', row).anomalies).toBe('Surconsommation, Prix du litre élevé');
    expect(values('fuel', row, OPERATOR)).not.toHaveProperty('anomalies');
  });

  it('every column has a label in both languages', () => {
    Object.entries(SOURCES).forEach(([module, source]) => {
      source.columns(ADMIN).forEach(({ key }) => {
        expect({ module, key, fr: EXPORT_LABELS.fr.columns[module][key] }).toEqual(expect.objectContaining({ fr: expect.any(String) }));
        expect({ module, key, en: EXPORT_LABELS.en.columns[module][key] }).toEqual(expect.objectContaining({ en: expect.any(String) }));
      });
    });
  });
});

describe('renderPdf', () => {
  it('writes the header, the filters, the summary and every row', async () => {
    const buffer = await renderPdf(input());
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    const content = await text(buffer);
    expect(content).toContain('Conteneurs');
    expect(content).toContain('Généré le 24/10/2026 11:02 par Alice Admin');
    expect(content).toContain('Statut : Traité');
    expect(content).toContain('323');
    expect(content).toContain('MSX232323');
    expect(content).toContain('BOLLORE TRANSPORT 8');
    expect(content).toContain('19/10/2026 18:27');
    expect(content).toContain('Page 1 / 1');
  });

  it('runs over as many pages as needed, header repeated, numbered', async () => {
    const rows = Array.from({ length: 120 }, (_, index) => ({ ...CONTAINER, container_number: `MSCU${String(index).padStart(7, '0')}` }));
    const buffer = await renderPdf(input({ rows }));
    const pages = pageCount(buffer);
    expect(pages).toBeGreaterThan(2);
    const content = await text(buffer);
    expect(content).toContain(`Page 2 / ${pages}`);
    expect(content.match(/N° conteneur/g).length).toBeGreaterThan(1);
  });

  it('says so when no record matches, and writes English on request', async () => {
    const content = await text(await renderPdf(input({ rows: [], language: 'en', filters: [] })));
    expect(content).toContain('No record matches these filters.');
    expect(content).toContain('No filter: every record.');
    expect(content).toContain('Containers');
  });
});

describe('renderXlsx', () => {
  it('writes a data sheet (typed cells, frozen header, filters) and an information sheet', async () => {
    const buffer = await renderXlsx(input({ rows: [CONTAINER, { ...CONTAINER, container_number: 'TGHU7654321', last_movement_at: null }] }));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const [data, info] = workbook.worksheets;
    expect(data.name).toBe('Conteneurs');
    expect(data.getRow(1).getCell(1).value).toBe('N° conteneur');
    expect(data.getRow(2).getCell(1).value).toBe('MSX232323');
    const movementAt = data.getRow(2).getCell(11).value;
    expect(movementAt).toBeInstanceOf(Date);
    expect(movementAt.toISOString()).toBe('2026-10-19T18:27:00.000Z');
    expect(data.getRow(3).getCell(11).value).toBeNull();
    expect(data.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(data.autoFilter).toBeTruthy();
    expect(info.name).toBe('Informations');
    const infoText = info.getSheetValues().flat().filter(Boolean).join(' | ');
    expect(infoText).toContain('Statut : Traité');
    expect(infoText).toContain('Sur le parc | 323');
  });
});
