// Liste des dossiers : réponse transmise telle que le modèle la calcule (aucune base).
jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/billingFileModel', () => ({ findPaginated: jest.fn() }));

const fileModel = require('../../models/billingFileModel');
const controller = require('../billingFileController');

function response() {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
}
const body = (res) => res.json.mock.calls[0][0];

describe('billingFileController.list', () => {
  it('gives the files, the counts by status and what the filtered files still owe or are owed', async () => {
    const pagination = { page: 1, limit: 5, total: 2, totalPages: 1 };
    const counts = { ouvert: 1, facture: 1, annule: 0 };
    const balances = { to_collect: 35400, to_refund: 0 };
    fileModel.findPaginated.mockResolvedValue({ data: [{ id: 3 }], pagination, counts, balances });
    const res = response();

    await controller.list({ query: { client_id: 308, limit: 5 } }, res, jest.fn());

    expect(fileModel.findPaginated).toHaveBeenCalledWith({ client_id: 308, limit: 5 });
    expect(body(res).data).toEqual({ billing_files: [{ id: 3 }], pagination, counts, balances });
  });
});
