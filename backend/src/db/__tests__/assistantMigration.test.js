// Migration de l'assistant : SQL vérifié sur un Knex simulé (aucune base).
const migration = require('../migrations/20261106000001_assistant');
const { MESSAGE_STATUSES, MESSAGE_REASONS } = require('../../constants/assistant');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

const run = async (direction) => {
  const statements = [];
  await migration[direction]({ raw: jest.fn(async (sql) => statements.push(squash(sql))) });
  return statements.join('\n');
};

const listIn = (sql, constraint) => {
  const match = sql.match(new RegExp(`${constraint} CHECK \\([^)]*?IN \\(([^)]+)\\)`));
  return match[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
};

describe('20261106000001_assistant — up', () => {
  it('creates conversations, messages and daily usage, invisible to the Supabase REST API', async () => {
    const sql = await run('up');
    for (const table of ['assistant_conversations', 'assistant_messages', 'assistant_usage']) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE ${table} \\(`));
      expect(sql).toMatch(new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`));
    }
  });

  it('erases a conversation with its messages, and everything with the account', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/user_id integer NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
    expect(sql).toMatch(/conversation_id integer NOT NULL REFERENCES assistant_conversations\(id\) ON DELETE CASCADE/);
  });

  it('allows exactly the statuses, refusal reasons and failure causes of the code', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'assistant_messages_status_check')).toEqual([...MESSAGE_STATUSES]);
    expect(listIn(sql, 'assistant_messages_reason_check')).toEqual([...MESSAGE_REASONS]);
  });

  it('keeps one usage row per account and Douala day', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/PRIMARY KEY \(user_id, day\)/);
    expect(sql).toMatch(/assistant_usage_counts_check CHECK \(questions >= 0 AND gemini_calls >= 0\)/);
  });

  it('indexes the list of conversations and the retention purge', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE INDEX idx_assistant_conversations_user ON assistant_conversations\(user_id, last_message_at DESC, id DESC\)/);
    expect(sql).toMatch(/CREATE INDEX idx_assistant_conversations_last ON assistant_conversations\(last_message_at\)/);
    expect(sql).toMatch(/CREATE INDEX idx_assistant_messages_conversation ON assistant_messages\(conversation_id, id\)/);
  });
});

describe('20261106000001_assistant — down', () => {
  it('drops the three tables, children first', async () => {
    const sql = await run('down');
    expect(sql.indexOf('assistant_messages')).toBeLessThan(sql.indexOf('assistant_conversations'));
    expect(sql).toMatch(/DROP TABLE IF EXISTS assistant_usage/);
  });
});
