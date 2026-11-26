// Assistant, de bout en bout côté HTTP : routes → authentification → permission → validation Joi →
// contrôleur → service (simulé). La logique est testée dans assistantService.test.js et assistant/__tests__.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => {
  const db = jest.fn(() => {
    throw new Error('Accès base inattendu');
  });
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../services/assistantService', () => ({
  ask: jest.fn(),
  status: jest.fn(),
  quick: jest.fn(),
  listConversations: jest.fn(),
  conversationOf: jest.fn(),
  deleteConversation: jest.fn(),
  deleteAllConversations: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const service = require('../services/assistantService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const ACCOUNTS = {
  1: { role: 'admin' },
  3: { role: 'operator' },
  4: { role: 'viewer', language: 'en' },
  5: { role: 'viewer', is_active: false },
  6: { role: 'admin', must_change_password: true },
  7: { role: 'viewer' },
  8: { role: 'viewer' },
};
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) =>
    ACCOUNTS[id] ? { id, email: `compte${id}@example.com`, is_active: true, can_import: false, must_change_password: false, language: 'fr', ...ACCOUNTS[id] } : null
  );
  service.ask.mockResolvedValue({ conversation: { id: 11, title: 'Q' }, message: { id: 1, status: 'ok', parts: [] }, quota: { used: 1, limit: 40, remaining: 39 } });
  service.status.mockResolvedValue({ brain: 'ok', quota: { used: 0, limit: 40, remaining: 40, reserve_reached: false }, quick: [{ key: 'alertes' }] });
  service.quick.mockResolvedValue({ key: 'alertes', text: '0 alerte ouverte.', sources: [], data_as_of: 'x' });
  service.listConversations.mockResolvedValue([]);
  service.conversationOf.mockResolvedValue({ conversation: { id: 11 }, messages: [] });
  service.deleteConversation.mockResolvedValue();
  service.deleteAllConversations.mockResolvedValue(2);
});

const api = () => request(server);

describe('POST /api/assistant/messages', () => {
  it.each([1, 3, 4])('lets every role ask (account %s), with its own token and language', async (id) => {
    // Un seul jeton : deux appels à token() à cheval sur une seconde donneraient deux jetons différents.
    const authorization = token(id);
    const res = await api().post('/api/assistant/messages').set('Authorization', authorization).send({ question: '  Combien de bookings en retard ?  ' });
    expect(res.status).toBe(200);
    expect(res.body.data.conversation.id).toBe(11);
    const input = service.ask.mock.calls[0][0];
    expect(input).toMatchObject({ question: 'Combien de bookings en retard ?', authorization, lang: id === 4 ? 'en' : 'fr' });
    expect(input.user.id).toBe(id);
    expect(input.conversationId).toBeUndefined();
  });

  it('passes the conversation to continue', async () => {
    await api().post('/api/assistant/messages').set('Authorization', token(3)).send({ question: 'Et hier ?', conversation_id: 11 });
    expect(service.ask.mock.calls[0][0].conversationId).toBe(11);
  });

  it.each([
    [{}, 'La question est obligatoire.'],
    [{ question: '   ' }, 'La question est obligatoire.'],
    [{ question: 'a'.repeat(501) }, 'La question ne doit pas dépasser 500 caractères.'],
    [{ question: 'Q', conversation_id: 'abc' }, 'Conversation invalide.'],
    [{ question: 42 }, 'La question doit être un texte.'],
  ])('refuses an invalid body %j', async (body, message) => {
    const res = await api().post('/api/assistant/messages').set('Authorization', token(1)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
    expect(service.ask).not.toHaveBeenCalled();
  });

  it('refuses a deactivated account, a temporary password, and no token', async () => {
    expect((await api().post('/api/assistant/messages').set('Authorization', token(5)).send({ question: 'Q' })).status).toBe(401);
    expect((await api().post('/api/assistant/messages').set('Authorization', token(6)).send({ question: 'Q' })).status).toBe(403);
    expect((await api().post('/api/assistant/messages').send({ question: 'Q' })).status).toBe(401);
    expect(service.ask).not.toHaveBeenCalled();
  });

  it('reports the daily limit as 429 with a French message', async () => {
    const err = new Error('Vous avez atteint le nombre de questions du jour. Les questions rapides restent disponibles.');
    err.status = 429;
    service.ask.mockRejectedValue(err);
    const res = await api().post('/api/assistant/messages').set('Authorization', token(3)).send({ question: 'Q' });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe(err.message);
  });
});

describe('other assistant routes', () => {
  it('GET /status', async () => {
    const res = await api().get('/api/assistant/status').set('Authorization', token(4));
    expect(res.status).toBe(200);
    expect(res.body.data.brain).toBe('ok');
    expect(service.status.mock.calls[0][0].id).toBe(4);
  });

  it('POST /quick validates the key', async () => {
    const ok = await api().post('/api/assistant/quick').set('Authorization', token(3)).send({ key: 'alertes' });
    expect(ok.status).toBe(200);
    expect(service.quick).toHaveBeenCalledWith('alertes', expect.objectContaining({ authorization: token(3), lang: 'fr' }));
    const bad = await api().post('/api/assistant/quick').set('Authorization', token(3)).send({ key: 'caisse' });
    expect(bad.status).toBe(400);
  });

  it('lists, reads and deletes only through the service with the account', async () => {
    expect((await api().get('/api/assistant/conversations').set('Authorization', token(3))).status).toBe(200);
    expect(service.listConversations.mock.calls[0][0].id).toBe(3);

    expect((await api().get('/api/assistant/conversations/11').set('Authorization', token(3))).status).toBe(200);
    expect(service.conversationOf).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), 11, 'fr');

    expect((await api().delete('/api/assistant/conversations/11').set('Authorization', token(3))).status).toBe(204);
    expect(service.deleteConversation).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), 11);

    const all = await api().delete('/api/assistant/conversations').set('Authorization', token(3));
    expect(all.status).toBe(200);
    expect(all.body.data).toEqual({ deleted: 2 });
  });

  it('refuses an invalid conversation id without calling the service', async () => {
    expect((await api().get('/api/assistant/conversations/abc').set('Authorization', token(3))).status).toBe(400);
    expect((await api().delete('/api/assistant/conversations/0').set('Authorization', token(3))).status).toBe(400);
    expect(service.conversationOf).not.toHaveBeenCalled();
    expect(service.deleteConversation).not.toHaveBeenCalled();
  });
});

describe('Rafales de questions : limite par personne', () => {
  // Derrière l'hébergeur, tous les utilisateurs arrivent par la même adresse : la limite compte par compte.
  it('allows 20 questions a minute to each account, whatever the others asked', async () => {
    const asSeven = token(7);
    for (let i = 0; i < 20; i += 1) {
      expect((await api().post('/api/assistant/quick').set('Authorization', asSeven).send({ key: 'alertes' })).status).toBe(200);
    }
    const blocked = await api().post('/api/assistant/quick').set('Authorization', asSeven).send({ key: 'alertes' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('Trop de requêtes : patientez un instant, puis réessayez.');

    expect((await api().post('/api/assistant/quick').set('Authorization', token(8)).send({ key: 'alertes' })).status).toBe(200);
  });
});

describe('Questions venues d’un copier-coller', () => {
  it('cleans invisible control characters (NUL) before the service, instead of failing in the database', async () => {
    const res = await api().post('/api/assistant/messages').set('Authorization', token(3)).send({ question: 'Combien de\u0000 bookings\u0007 ?' });
    expect(res.status).toBe(200);
    expect(service.ask.mock.calls[0][0].question).toBe('Combien de bookings ?');
  });

  it('refuses a question made only of control characters, in French', async () => {
    const res = await api().post('/api/assistant/messages').set('Authorization', token(3)).send({ question: '\u0000\u0001' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La question est obligatoire.');
    expect(service.ask).not.toHaveBeenCalled();
  });
});
