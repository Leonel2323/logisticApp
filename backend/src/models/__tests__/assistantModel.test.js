jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../assistantModel');

beforeEach(() => db.fake.reset());

const sqlOf = (pattern) => db.fake.sql().find((sql) => pattern.test(sql));

describe('assistantModel', () => {
  describe('recentModelTurns', () => {
    it('reads the last messages with their status, refusals included, oldest first', async () => {
      db.fake.when(/from "assistant_messages"/, [
        { role: 'assistant', model_text: null, status: 'refus', reason: 'ecriture' },
        { role: 'user', model_text: 'suprime un client', status: null, reason: null },
      ]);
      const rows = await model.recentModelTurns(5, 6);
      expect(rows.map((row) => row.role)).toEqual(['user', 'assistant']);
      const sql = sqlOf(/from "assistant_messages"/);
      expect(sql).toMatch(/select "role", "model_text", "status", "reason"/);
      expect(sql).not.toMatch(/model_text" is not null/);
    });
  });

  describe('findMentions', () => {
    it('looks up only what the question contains, without loading whole tables', async () => {
      db.fake.when(/from "clients"/, [{ id: 308, name: 'Hauts Plateaux Agro SARL', code: 'CLI0020' }]);
      const mentions = await model.findMentions('Que doit Hauts Plateaux sur DLA9697226 ?');
      expect(mentions.clients).toEqual([{ id: 308, name: 'Hauts Plateaux Agro SARL', code: 'CLI0020' }]);
      const clients = sqlOf(/from "clients"/);
      expect(clients).toMatch(/position\(lower\("name"\) in \$1\) > 0/);
      expect(clients).toMatch(/limit \$\d/);
      // Identifiants : mots de la question seulement, comparés en majuscules ; jamais un booking supprimé.
      expect(sqlOf(/from "bookings"/)).toMatch(/upper\("booking_number"\) = any\(\$1\)/);
      expect(sqlOf(/from "bookings"/)).toMatch(/"deleted_at" is null/);
      // Candidats : mots d'au moins 5 caractères avec un chiffre ou en majuscules (numéros, immatriculations).
      expect(db.fake.find(/from "bookings"/)[0].bindings[0]).toEqual(['DLA9697226']);
      db.fake.reset();
      await model.findMentions('Où est MSCUTEST ?');
      expect(db.fake.find(/from "containers"/)[0].bindings[0]).toEqual(['MSCUTEST']);
      expect(sqlOf(/from "drivers"/)).toMatch(/"deleted_at" is null/);
      expect(sqlOf(/from "vehicles"/)).toMatch(/"deleted_at" is null/);
    });

    it('skips the identifier lookups when the question has no candidate word', async () => {
      await model.findMentions('Bonjour ?');
      expect(sqlOf(/from "bookings"/)).toBeUndefined();
      expect(sqlOf(/from "clients"/)).toBeDefined();
    });
  });

  it('only finds a conversation of its owner', async () => {
    await model.findConversation(7, 3);
    expect(sqlOf(/from "assistant_conversations"/)).toMatch(/where "id" = \$1 and "user_id" = \$2/);
  });

  it('adds to the usage of the day with one upsert', async () => {
    await model.addUsage(3, '2026-10-31', { questions: 1, gemini_calls: 2 });
    const sql = sqlOf(/insert into "assistant_usage"/);
    expect(sql).toMatch(/on conflict \("user_id", "day"\) do update set/);
    expect(sql).toMatch(/"questions" = "assistant_usage"\."questions" \+ "excluded"\."questions"/);
  });

  it('purges conversations idle for longer than the retention', async () => {
    await model.purgeOlderThan(90);
    expect(sqlOf(/delete from "assistant_conversations"/)).toMatch(/"last_message_at" < now\(\) - make_interval\(days => \$1\)/);
  });

  it('saves a question and its answer with the conversation in one transaction', async () => {
    await model.saveExchange({
      conversationId: 7,
      tokenMap: { entries: {}, counters: {} },
      question: { text: 'Q', model_text: 'Q' },
      answer: { status: 'ok', model_text: 'R', sources: [], tools: ['bookings'], candidates: [], data_as_of: null, gemini_calls: 2, latency_ms: 900 },
    });
    const sql = db.fake.sql();
    expect(sql[0]).toMatch(/^BEGIN/);
    expect(sql.filter((statement) => /insert into "assistant_messages"/.test(statement))).toHaveLength(2);
    expect(sql.some((statement) => /update "assistant_conversations"/.test(statement))).toBe(true);
    expect(sql[sql.length - 1]).toMatch(/^COMMIT/);
  });
});
