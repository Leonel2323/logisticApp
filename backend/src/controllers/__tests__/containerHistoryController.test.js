jest.mock('../../services/containerHistoryService', () => ({ movementReport: jest.fn(), containerHistory: jest.fn() }));
jest.mock('../../services/containerHistoryPdfService', () => ({
  renderContainerHistory: jest.fn(),
  historyFileName: jest.fn((container) => `historique-${container.container_number}.pdf`),
}));

const historyService = require('../../services/containerHistoryService');
const pdfService = require('../../services/containerHistoryPdfService');
const { movementReport, historyPdf } = require('../containerHistoryController');

function mockRes() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.set = jest.fn(() => res);
  res.end = jest.fn(() => res);
  return res;
}
const USER = { id: 1, full_name: 'Alice Admin', email: 'alice@sobro.cm', language: 'en', role: 'viewer', is_active: true };

beforeEach(() => jest.clearAllMocks());

describe('movementReport', () => {
  it('answers the report of the movement', async () => {
    historyService.movementReport.mockResolvedValue({ movement: { id: 3 } });
    const res = mockRes();

    await movementReport({ user: USER, params: { id: 5, movementId: 3 } }, res, jest.fn());

    expect(historyService.movementReport).toHaveBeenCalledWith(5, 3);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { movement: { id: 3 } }, error: null });
  });

  it('answers 404 for an unknown container, and forwards a 404 movement', async () => {
    historyService.movementReport.mockResolvedValueOnce(null);
    const res = mockRes();
    await movementReport({ user: USER, params: { id: 99, movementId: 3 } }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Conteneur introuvable.' }));

    const err = Object.assign(new Error('Mouvement introuvable.'), { status: 404 });
    historyService.movementReport.mockRejectedValueOnce(err);
    const next = jest.fn();
    await movementReport({ user: USER, params: { id: 5, movementId: 77 } }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('historyPdf', () => {
  const HISTORY = { container: { id: 5, container_number: 'MSCU1234567' } };

  it('sends the PDF in the language asked, else the one of the account, named after the container, never cached', async () => {
    historyService.containerHistory.mockResolvedValue(HISTORY);
    pdfService.renderContainerHistory.mockResolvedValue(Buffer.from('%PDF-1.3'));
    const res = mockRes();

    await historyPdf({ user: USER, params: { id: 5 }, query: { download: true } }, res, jest.fn());

    expect(pdfService.renderContainerHistory).toHaveBeenCalledWith(HISTORY, { language: 'en', generatedBy: 'Alice Admin' });
    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'application/pdf',
      'Content-Length': '8',
      'Content-Disposition': 'attachment; filename="historique-MSCU1234567.pdf"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.end).toHaveBeenCalledWith(Buffer.from('%PDF-1.3'));

    await historyPdf({ user: { ...USER, full_name: null }, params: { id: 5 }, query: { lang: 'fr' } }, mockRes(), jest.fn());
    expect(pdfService.renderContainerHistory).toHaveBeenLastCalledWith(HISTORY, { language: 'fr', generatedBy: 'alice@sobro.cm' });
  });

  it('opens the PDF in the browser by default (printing)', async () => {
    historyService.containerHistory.mockResolvedValue(HISTORY);
    pdfService.renderContainerHistory.mockResolvedValue(Buffer.from('%PDF'));
    const res = mockRes();
    await historyPdf({ user: USER, params: { id: 5 }, query: {} }, res, jest.fn());
    expect(res.set.mock.calls[0][0]['Content-Disposition']).toBe('inline; filename="historique-MSCU1234567.pdf"');
  });

  it('answers 404 for an unknown container, and forwards a rendering failure', async () => {
    historyService.containerHistory.mockResolvedValueOnce(null);
    const res = mockRes();
    await historyPdf({ user: USER, params: { id: 99 }, query: {} }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
    expect(pdfService.renderContainerHistory).not.toHaveBeenCalled();

    historyService.containerHistory.mockResolvedValueOnce(HISTORY);
    const err = new Error('pdfkit');
    pdfService.renderContainerHistory.mockRejectedValueOnce(err);
    const next = jest.fn();
    await historyPdf({ user: USER, params: { id: 5 }, query: {} }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});
