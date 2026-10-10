jest.mock('../../config/env', () => ({ nodeEnv: 'development' }));

const { notFoundHandler, errorHandler } = require('../errorHandler');

function mockRes() {
  return { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
}

function handle(err) {
  const res = mockRes();
  errorHandler(err, { method: 'POST', originalUrl: '/api/bookings' }, res, jest.fn());
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
}

function pgError(code, detail) {
  return Object.assign(new Error(`insert into "bookings" ... - ${detail}`), { code, detail, table: 'bookings' });
}

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('notFoundHandler', () => {
  it('answers 404 in French', () => {
    const res = mockRes();

    notFoundHandler({ method: 'GET', originalUrl: '/api/inexistant' }, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ success: false, data: null, error: 'Route introuvable : GET /api/inexistant' });
  });
});

describe('errorHandler', () => {
  it('keeps the message of deliberate 4xx errors', () => {
    const err = Object.assign(new Error('Le booking #12 n\'existe pas.'), { status: 404 });

    expect(handle(err)).toEqual({ status: 404, body: { success: false, data: null, error: 'Le booking #12 n\'existe pas.' } });
  });

  it('never exposes the message of an unexpected error, even in development', () => {
    const { status, body } = handle(new Error('connect ECONNREFUSED 10.0.0.1:5432'));

    expect(status).toBe(500);
    expect(body.error).toBe('Erreur interne du serveur.');
    expect(console.error).toHaveBeenCalled();
  });

  it.each([
    ['23503', 409, 'Opération impossible : une donnée liée est introuvable ou encore utilisée.'],
    ['23505', 409, 'Cette valeur existe déjà.'],
    ['23514', 400, 'Valeur non autorisée par les règles de la base de données.'],
    ['23502', 400, 'Une valeur obligatoire est manquante.'],
    ['22P02', 400, 'Format de donnée invalide.'],
    ['22001', 400, 'Une valeur dépasse la longueur autorisée.'],
  ])('translates PostgreSQL error %s without leaking SQL', (code, expectedStatus, expectedMessage) => {
    const { status, body } = handle(pgError(code, 'Key (client_id)=(999) is not present in table "clients".'));

    expect(status).toBe(expectedStatus);
    expect(body.error).toBe(expectedMessage);
    expect(JSON.stringify(body)).not.toMatch(/insert into|clients|Key \(/);
  });

  it('logs the full error server-side', () => {
    const err = pgError('23503', 'detail');

    handle(err);

    expect(console.error).toHaveBeenCalledWith(err);
  });
});
