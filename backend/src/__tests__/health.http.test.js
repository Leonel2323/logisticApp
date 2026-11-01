// Santé du service : /health répond sans toucher la base (inchangé) ; /health/ready vérifie aussi la base,
// pour l'hébergeur (une instance sans base ne reçoit pas de trafic).
jest.mock('../config/db', () => {
  const db = jest.fn(() => {
    throw new Error('Accès base inattendu');
  });
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/healthModel', () => ({ pingDatabase: jest.fn() }));

const request = require('supertest');
const app = require('../app');
const healthModel = require('../models/healthModel');

beforeEach(() => jest.clearAllMocks());

describe('GET /api/health', () => {
  it('answers without touching the database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
    expect(healthModel.pingDatabase).not.toHaveBeenCalled();
  });

  it('keeps the CORS answer of development open, as before', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://192.168.1.20:5173');
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-expose-headers']).toBe('Content-Disposition');
  });
});

describe('GET /api/health/ready', () => {
  it('answers 200 when the database answers', async () => {
    healthModel.pingDatabase.mockResolvedValue(true);
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok', database: 'ok' }, error: null });
  });

  it('answers 503 in French, without technical detail, when the database does not answer', async () => {
    healthModel.pingDatabase.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1:5432'));
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.error).toBe('Base de données injoignable.');
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });
});
