jest.mock('../../models/importFileModel', () => ({
  create: jest.fn(),
  findVisible: jest.fn(),
  list: jest.fn(),
  stats: jest.fn(),
  sharesOf: jest.fn(),
  markImported: jest.fn(),
  remove: jest.fn(),
  addShares: jest.fn(),
  removeShare: jest.fn(),
  recipients: jest.fn(),
}));
jest.mock('../../models/bookingModel', () => ({ create: jest.fn() }));
jest.mock('../auditService', () => ({
  logSafely: jest.fn(async () => {}),
  record: jest.fn(async (req, spec, work) => {
    const result = await work('trx');
    if (result && spec.details) spec.details(result);
    return result;
  }),
}));
jest.mock('../excelImportService', () => {
  class ImportFileError extends Error {
    constructor(message) {
      super(message);
      this.status = 400;
    }
  }
  return { readWorkbook: jest.fn(), importRows: jest.fn(), ImportFileError };
});
jest.mock('../bookingDocumentService', () => {
  class DocumentError extends Error {
    constructor(message) {
      super(message);
      this.status = 400;
    }
  }
  return { extractBookingDocument: jest.fn(), DocumentError };
});

const importFileModel = require('../../models/importFileModel');
const bookingModel = require('../../models/bookingModel');
const audit = require('../auditService');
const importLock = require('../importLock');
const { readWorkbook, importRows, ImportFileError } = require('../excelImportService');
const { extractBookingDocument, DocumentError } = require('../bookingDocumentService');
const service = require('../importFileService');

const ADMIN = { id: 1, role: 'admin' };
const SUP = { id: 3, role: 'supervisor', can_import: true };
const OTHER = { id: 5, role: 'supervisor', can_import: true };
const req = (user) => ({ user, ip: '127.0.0.1' });

const XLSX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x01]);
const PDF = Buffer.from('%PDF-1.7 contenu');
const upload = (buffer, originalname) => ({ buffer, originalname });

const FILE = {
  id: 9,
  file_name: 'GESTION DES BOOKING.xlsx',
  kind: 'excel',
  mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  status: 'analysed',
  uploaded_by: SUP.id,
  content: XLSX,
  preview: { report: {} },
};
const PDF_FIELDS = { booking_number: 'ZU1425001', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01', end_date: '2026-10-31', planned_quantity: 6 };

beforeEach(() => {
  jest.clearAllMocks();
  importLock.release();
  importFileModel.create.mockImplementation(async (data) => ({ id: 9, ...data, content: undefined }));
  importFileModel.sharesOf.mockResolvedValue(new Map());
});

describe('upload : chaque fichier analysé est conservé', () => {
  it('analyses a tracking Excel file without writing anything, and keeps it « analysed »', async () => {
    readWorkbook.mockResolvedValue({ sheetName: 'BOOKING', headerRow: 15, endRow: 31, ignoredBelow: 0, rows: [{}, {}] });
    importRows.mockResolvedValue({ dryRun: true, created: { bookings: 1 } });

    const file = await service.upload(SUP, upload(XLSX, 'suivi.xlsx'));

    expect(importRows).toHaveBeenCalledWith([{}, {}], { dryRun: true, userId: 3 });
    const saved = importFileModel.create.mock.calls[0][0];
    expect(saved).toMatchObject({ file_name: 'suivi.xlsx', kind: 'excel', status: 'analysed', size_bytes: 5, uploaded_by: 3, error: null });
    expect(saved.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.preview.file).toMatchObject({ name: 'suivi.xlsx', sheetName: 'BOOKING' });
    // Le contenu n'est jamais renvoyé à l'écran.
    expect(file).not.toHaveProperty('content');
    expect(file).toMatchObject({ can_manage: true, shared_with_me: false });
    expect(audit.logSafely).toHaveBeenCalledWith(expect.objectContaining({ action: 'import_file.upload', resourceId: 9 }));
  });

  it('keeps an unreadable file « failed », with the reason (history of attempts)', async () => {
    readWorkbook.mockRejectedValue(new ImportFileError("Ligne d'en-tête introuvable (colonnes obligatoires : DATE, N°TC)."));

    await service.upload(SUP, upload(XLSX, 'autre.xlsx'));

    expect(importFileModel.create.mock.calls[0][0]).toMatchObject({ status: 'failed', preview: null, error: "Ligne d'en-tête introuvable (colonnes obligatoires : DATE, N°TC)." });
  });

  it('refuses a sheet without data or above 100 rows, as « failed »', async () => {
    readWorkbook.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: Array.from({ length: 101 }, () => ({})) });

    await service.upload(SUP, upload(XLSX, 'vide.xlsx'));
    await service.upload(SUP, upload(XLSX, 'gros.xlsx'));

    expect(importFileModel.create.mock.calls[0][0].error).toBe("Aucune ligne de données sous l'en-tête.");
    expect(importFileModel.create.mock.calls[1][0].error).toMatch(/^Trop de lignes \(101\) : 100 maximum/);
  });

  it('reads a PDF as a booking confirmation', async () => {
    extractBookingDocument.mockResolvedValue({ source: 'pdf', fields: PDF_FIELDS, missing: [], warnings: [] });

    await service.upload(SUP, upload(PDF, 'confirmation.pdf'));

    expect(extractBookingDocument).toHaveBeenCalledWith({ buffer: PDF, originalname: 'confirmation.pdf' });
    expect(importFileModel.create.mock.calls[0][0]).toMatchObject({ kind: 'pdf', mime_type: 'application/pdf', status: 'analysed', preview: { document: { fields: PDF_FIELDS } } });
  });

  it('marks « failed » a PDF where no booking information is found', async () => {
    extractBookingDocument.mockResolvedValue({ source: 'pdf', fields: {}, missing: [], warnings: [] });

    await service.upload(SUP, upload(PDF, 'facture.pdf'));

    expect(importFileModel.create.mock.calls[0][0].error).toMatch(/^Aucune information de booking reconnue dans ce PDF/);
  });

  it('lets an infrastructure failure surface instead of blaming the file', async () => {
    readWorkbook.mockResolvedValue({ rows: [{}] });
    importRows.mockRejectedValue(new Error('connexion perdue'));

    await expect(service.upload(SUP, upload(XLSX, 'suivi.xlsx'))).rejects.toThrow('connexion perdue');
    expect(importFileModel.create).not.toHaveBeenCalled();
  });

  it.each([[DocumentError], [ImportFileError]])('treats %p as a reading failure', async (ErrorType) => {
    extractBookingDocument.mockRejectedValue(new ErrorType('PDF scanné : aucun texte à lire.'));

    await service.upload(SUP, upload(PDF, 'scan.pdf'));

    expect(importFileModel.create.mock.calls[0][0]).toMatchObject({ status: 'failed', error: 'PDF scanné : aucun texte à lire.' });
  });
});

describe('commit : import depuis la copie conservée', () => {
  it('imports the stored Excel file once, under the shared lock, and records it', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);
    readWorkbook.mockResolvedValue({ sheetName: 'BOOKING', headerRow: 15, endRow: 31, ignoredBelow: 0, rows: [{}] });
    importRows.mockResolvedValue({ total: 1, created: { bookings: 1 }, errors: [] });
    importFileModel.markImported.mockResolvedValue({ ...FILE, content: undefined, status: 'imported' });

    const file = await service.commit(req(SUP), 9);

    expect(importFileModel.findVisible).toHaveBeenCalledWith(9, { userId: 3, isAdmin: false, scope: undefined }, { withContent: true });
    expect(readWorkbook).toHaveBeenCalledWith(XLSX);
    expect(importRows).toHaveBeenCalledWith([{}], { dryRun: false, userId: 3 });
    expect(importFileModel.markImported).toHaveBeenCalledWith(9, { userId: 3, result: expect.objectContaining({ report: expect.any(Object) }) });
    expect(audit.logSafely).toHaveBeenCalledWith(expect.objectContaining({ action: 'import.commit', resourceId: 9 }));
    expect(file.status).toBe('imported');
    // Verrou rendu : un autre import peut suivre.
    expect(importLock.acquire()).toBe(true);
  });

  it('refuses while another import runs (one real import at a time)', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);
    importLock.acquire();

    await expect(service.commit(req(SUP), 9)).rejects.toMatchObject({ status: 409, message: 'Un import est déjà en cours. Réessayez dans quelques instants.' });
    expect(importRows).not.toHaveBeenCalled();
  });

  it('refuses a failed or already imported file, and ignores a file the account cannot see', async () => {
    importFileModel.findVisible
      .mockResolvedValueOnce({ ...FILE, status: 'failed' })
      .mockResolvedValueOnce({ ...FILE, status: 'imported', imported_at: '2026-10-14T09:00:00.000Z' })
      .mockResolvedValueOnce(null);

    await expect(service.commit(req(SUP), 9)).rejects.toMatchObject({ status: 409, message: 'Ce fichier n’a pas pu être lu : il ne peut pas être importé.' });
    await expect(service.commit(req(SUP), 9)).rejects.toMatchObject({ status: 409, message: 'Ce fichier a déjà été importé le 14/10/2026 à 10:00.' });
    await expect(service.commit(req(SUP), 9)).resolves.toBeNull();
  });

  it('creates the booking read in a complete PDF, in the audited transaction', async () => {
    importFileModel.findVisible.mockResolvedValue({ ...FILE, kind: 'pdf', content: PDF, file_name: 'confirmation.pdf' });
    extractBookingDocument.mockResolvedValue({ fields: PDF_FIELDS, missing: [], existing_booking: null });
    bookingModel.create.mockResolvedValue({ id: 120, ...PDF_FIELDS });
    importFileModel.markImported.mockResolvedValue({ ...FILE, kind: 'pdf', status: 'imported' });

    await service.commit(req(SUP), 9);

    // Mêmes conversions que la route de création (schéma Joi partagé) : dates en objets Date.
    expect(bookingModel.create).toHaveBeenCalledWith(
      { ...PDF_FIELDS, start_date: new Date('2026-10-01'), end_date: new Date('2026-10-31'), created_by: 3 },
      'trx'
    );
    expect(importFileModel.markImported).toHaveBeenCalledWith(9, { userId: 3, result: { booking: { id: 120, booking_number: 'ZU1425001' } } }, 'trx');
    expect(audit.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'booking.create', resource: 'bookings' }), expect.any(Function));
  });

  it('sends an incomplete PDF to the booking form, and never duplicates an existing booking', async () => {
    importFileModel.findVisible.mockResolvedValue({ ...FILE, kind: 'pdf', content: PDF });
    extractBookingDocument
      .mockResolvedValueOnce({ fields: {}, missing: [{ field: 'end_date', label: 'Date de fin' }, { field: 'client_id', label: 'Client' }], existing_booking: null })
      .mockResolvedValueOnce({ fields: PDF_FIELDS, missing: [], existing_booking: { id: 4, booking_number: 'ZU1425001' } });

    await expect(service.commit(req(SUP), 9)).rejects.toMatchObject({
      status: 422,
      message: 'Informations manquantes dans le PDF : Date de fin, Client. Complétez-les dans le formulaire du booking.',
    });
    await expect(service.commit(req(SUP), 9)).rejects.toMatchObject({ status: 409, message: 'Le booking « ZU1425001 » est déjà enregistré : rien à créer.' });
    expect(bookingModel.create).not.toHaveBeenCalled();
  });
});

describe('partage, retrait, suppression', () => {
  it('shares with accounts that have import access, never with the author, and records it', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);
    importFileModel.recipients.mockResolvedValue([{ id: 1 }, { id: 5 }]);
    importFileModel.addShares.mockResolvedValue([5]);

    await service.share(req(SUP), 9, [5, 3, 5]);

    expect(importFileModel.recipients).toHaveBeenCalledWith(3);
    expect(importFileModel.addShares).toHaveBeenCalledWith(9, [5], 3);
    expect(audit.logSafely).toHaveBeenCalledWith(expect.objectContaining({ action: 'import_file.share', details: { file_name: FILE.file_name, user_ids: [5] } }));
  });

  it('refuses a recipient without import access (nothing shared)', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);
    importFileModel.recipients.mockResolvedValue([{ id: 1 }]);

    await expect(service.share(req(SUP), 9, [7])).rejects.toMatchObject({ status: 400 });
    expect(importFileModel.addShares).not.toHaveBeenCalled();
  });

  it('lets only the author or an admin share and delete', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);

    await expect(service.share(req(OTHER), 9, [1])).rejects.toMatchObject({ status: 403, message: 'Seul l’auteur du fichier ou un administrateur peut le partager.' });
    await expect(service.remove(req(OTHER), 9)).rejects.toMatchObject({ status: 403, message: 'Seul l’auteur du fichier ou un administrateur peut le supprimer.' });

    importFileModel.remove.mockResolvedValue({ id: 9, file_name: FILE.file_name, kind: 'excel', status: 'imported', uploaded_by: 3, size_bytes: 5 });
    await expect(service.remove(req(ADMIN), 9)).resolves.toMatchObject({ id: 9 });
    expect(importFileModel.remove).toHaveBeenCalledWith(9, 'trx');
    expect(audit.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'import_file.delete', resourceId: 9 }), expect.any(Function));
  });

  it('lets a recipient remove the file from their own list only', async () => {
    importFileModel.findVisible.mockResolvedValue(FILE);
    importFileModel.removeShare.mockResolvedValue(true);

    await expect(service.unshare(req(OTHER), 9, 5)).resolves.toEqual({ removed: true });
    await expect(service.unshare(req(OTHER), 9, 1)).rejects.toMatchObject({ status: 403, message: 'Vous ne pouvez retirer que votre propre accès à ce fichier.' });
    importFileModel.removeShare.mockResolvedValue(false);
    await expect(service.unshare(req(SUP), 9, 8)).rejects.toMatchObject({ status: 404 });
  });

  it('downloads only a visible file, and records the download', async () => {
    importFileModel.findVisible.mockResolvedValueOnce(FILE).mockResolvedValueOnce(null);

    await expect(service.download(req(OTHER), 9)).resolves.toEqual({ file_name: FILE.file_name, mime_type: FILE.mime_type, content: XLSX });
    expect(audit.logSafely).toHaveBeenCalledWith(expect.objectContaining({ action: 'import_file.download', resourceId: 9 }));
    await expect(service.download(req(OTHER), 10)).resolves.toBeNull();
  });

  it('says on each file what the account may do with it', async () => {
    importFileModel.list.mockResolvedValue({
      data: [{ ...FILE, preview: undefined, shares: [{ user_id: 5, full_name: 'Paul' }] }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    const { files } = await service.list(OTHER, { page: 1, limit: 10 });

    expect(importFileModel.list).toHaveBeenCalledWith({ userId: 5, isAdmin: false, scope: undefined }, { status: undefined, search: undefined, page: 1, limit: 10 });
    expect(files[0]).toMatchObject({ can_manage: false, shared_with_me: true });
    expect(files[0]).not.toHaveProperty('content');
  });
});
