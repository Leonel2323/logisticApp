// Migration des fondations de la facturation : SQL vérifié sur un Knex simulé (aucune base) ; le
// comportement réel est contrôlé à part, dans une transaction annulée.
const migration = require('../migrations/20261031000001_billing_foundations');
const billing = require('../../constants/billing');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

function fakeKnex(rows = [{ count: 0 }]) {
  const statements = [];
  const bindings = [];
  const raw = jest.fn(async (sql, values) => {
    statements.push(squash(sql));
    bindings.push(values);
    return { rows };
  });
  return { statements, bindings, raw };
}

const run = async (direction, rows) => {
  const knex = fakeKnex(rows);
  await migration[direction](knex);
  return { sql: knex.statements.join('\n'), knex };
};

const listIn = (sql, constraint) => {
  const match = sql.match(new RegExp(`${constraint} CHECK \\(\\w+ IN \\(([^)]+)\\)\\)`));
  return match[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
};

describe('20261031000001_billing_foundations — up', () => {
  it('creates the settings, counters, third parties and catalogue tables', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/CREATE TABLE app_settings \(/);
    expect(sql).toMatch(/CREATE TABLE document_counters \(/);
    expect(sql).toMatch(/CREATE TABLE third_parties \(/);
    expect(sql).toMatch(/CREATE TABLE billing_items \(/);
  });

  it('keeps settings append-only: a change is a new dated version', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_app_settings_append_only BEFORE UPDATE OR DELETE ON app_settings/);
    expect(sql).toMatch(/value jsonb NOT NULL/);
    expect(sql).toMatch(/effective_from date NOT NULL/);
  });

  it('counts each kind per year from zero, one row per kind and year', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/PRIMARY KEY \(kind, year\)/);
    expect(sql).toMatch(/last_value integer NOT NULL CHECK \(last_value >= 0 AND last_value <= 99999\)/);
  });

  it('ties the account to the nature in the database (70x, 47x, 275)', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/nature = 'prestation' AND account_number ~ '\^70'/);
    expect(sql).toMatch(/nature = 'debours' AND account_number ~ '\^47'/);
    expect(sql).toMatch(/nature = 'caution' AND account_number ~ '\^275'/);
    expect(sql).toMatch(/account_number varchar\(10\) NOT NULL REFERENCES chart_of_accounts\(account_number\)/);
  });

  it('requires receipt types for débours and cautions, and none for a service', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/nature = 'prestation' AND cardinality\(allowed_receipt_types\) = 0/);
    expect(sql).toMatch(/nature <> 'prestation' AND cardinality\(allowed_receipt_types\) > 0/);
    expect(sql).toMatch(/allowed_receipt_types <@ ARRAY\[/);
  });

  it('locks nature, account and receipt types once a catalogue item has been used', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_billing_items_lock BEFORE UPDATE OR DELETE ON billing_items/);
    expect(sql).toMatch(/OLD\.locked_at IS NOT NULL/);
    expect(sql).toMatch(/NEW\.nature IS DISTINCT FROM OLD\.nature/);
    expect(sql).toMatch(/NEW\.account_number IS DISTINCT FROM OLD\.account_number/);
    expect(sql).toMatch(/NEW\.allowed_receipt_types IS DISTINCT FROM OLD\.allowed_receipt_types/);
  });

  it('refuses duplicate third parties and catalogue labels, whatever the case or accents', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/name_key varchar\(150\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/label_key varchar\(120\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX idx_third_parties_niu ON third_parties \(niu\) WHERE niu IS NOT NULL/);
  });

  it('adds the legal identity fields to clients, with a unique NIU', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/ALTER TABLE clients ADD COLUMN niu varchar\(14\), ADD COLUMN rccm varchar\(40\), ADD COLUMN cni_number varchar\(20\)/);
    expect(sql).toMatch(/clients_niu_check CHECK \(niu IS NULL OR niu ~ '\^\[A-Z0-9\]\{14\}\$'\)/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX idx_clients_niu ON clients \(niu\) WHERE niu IS NOT NULL/);
  });

  it('adds the débours and caution accounts without touching existing ones', async () => {
    const { sql } = await run('up');
    expect(sql).toMatch(/INSERT INTO chart_of_accounts .* ON CONFLICT \(account_number\) DO NOTHING/);
    expect(sql).toContain("'4711'");
    expect(sql).toContain("'275'");
  });

  // Base vide (nouvel environnement, restauration, base de test) : le plan comptable du seed n'existe pas
  // encore quand les migrations tournent. Chaque compte du catalogue de départ doit donc être créé ici.
  it('creates every account the starting catalogue uses, so an empty database migrates without the seed', async () => {
    const { knex } = await run('up');
    const accountsSql = knex.statements.find((s) => s.startsWith('INSERT INTO chart_of_accounts'));
    const used = new Set(
      knex.statements
        .map((s, i) => (s.startsWith('INSERT INTO billing_items') ? knex.bindings[i][4] : null))
        .filter(Boolean)
    );
    expect(used.size).toBeGreaterThan(0);
    used.forEach((account) => expect(accountsSql).toContain(`'${account}'`));
  });

  it('starts with example settings flagged as such, so the admin knows what to replace', async () => {
    const { knex } = await run('up');
    const values = knex.bindings.flat().filter(Boolean).join(' ');
    expect(values).toContain('"is_example":true');
    expect(values).toContain('"base_rate_bp":1750');
    expect(values).toContain('"additional_pct":10');
    expect(values).toContain('"date":"2027-01-01"');
  });

  it('protects the new tables from the Supabase REST API', async () => {
    const { sql } = await run('up');
    ['app_settings', 'document_counters', 'third_parties', 'billing_items'].forEach((table) => {
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    });
  });

  it('keeps the constants in step with the CHECK constraints', async () => {
    const { sql } = await run('up');
    expect(listIn(sql, 'billing_items_nature_check')).toEqual([...billing.NATURES]);
    expect(listIn(sql, 'third_parties_kind_check')).toEqual([...billing.THIRD_PARTY_KINDS]);
    // Liste d'origine : la série SPC des spécimens s'ajoute au lot 3 (20261102000001_invoices).
    expect(listIn(sql, 'document_counters_kind_check')).toEqual(['DEB', 'FAC']);
    expect(listIn(sql, 'app_settings_key_check')).toEqual([...billing.SETTING_KEYS]);
    const receiptTypes = sql.match(/allowed_receipt_types <@ ARRAY\[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));
    expect(receiptTypes).toEqual([...billing.RECEIPT_TYPES]);
  });

  it('gives every seeded catalogue item an account matching its nature', () => {
    migration.CATALOGUE.forEach((item) => {
      expect(item.account_number.startsWith(billing.ACCOUNT_PREFIX_BY_NATURE[item.nature])).toBe(true);
      if (item.nature === 'prestation') expect(item.allowed_receipt_types).toEqual([]);
      else expect(item.allowed_receipt_types.length).toBeGreaterThan(0);
      item.allowed_receipt_types.forEach((type) => expect(billing.RECEIPT_TYPES).toContain(type));
    });
  });

  it('seeds example third parties of known kinds and unique codes', () => {
    const codes = migration.THIRD_PARTIES.map((tp) => tp.code);
    expect(new Set(codes).size).toBe(codes.length);
    migration.THIRD_PARTIES.forEach((tp) => expect(billing.THIRD_PARTY_KINDS).toContain(tp.kind));
  });
});

describe('20261031000001_billing_foundations — down', () => {
  it('refuses to roll back once a number has been allocated or data entered by a user', async () => {
    await expect(run('down', [{ count: 1 }])).rejects.toThrow('Rollback impossible');
  });

  it('drops everything it created when nothing has been used yet', async () => {
    const { sql } = await run('down', [{ count: 0 }]);
    expect(sql).toMatch(/DROP TABLE IF EXISTS billing_items/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS third_parties/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS document_counters/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS app_settings/);
    expect(sql).toMatch(/ALTER TABLE clients DROP COLUMN IF EXISTS niu/);
    expect(sql).toMatch(/DELETE FROM chart_of_accounts WHERE account_number IN \('4711', '275'\)/);
  });
});
