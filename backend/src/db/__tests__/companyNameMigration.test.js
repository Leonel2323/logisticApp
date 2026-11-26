// L'entreprise s'appelle FORTRANS SARL (décision du 2026-11-01) : identité d'exemple et libellé du catalogue.
// SQL vérifié sur un Knex simulé (aucune base).
const migration = require('../migrations/20261109000001_company_name_fortrans');
const { textKey } = require('../../utils/textKey');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

async function run(direction) {
  const statements = [];
  await migration[direction]({ raw: jest.fn(async (sql) => statements.push(squash(sql))) });
  return statements.join('\n');
}

describe('20261109000001_company_name_fortrans — up', () => {
  it('adds a version of the example legal identity named FORTRANS SARL, effective today in Douala, still an example', async () => {
    const sql = await run('up');
    expect(sql).toContain("INSERT INTO app_settings (key, value, effective_from, created_by)");
    expect(sql).toContain("jsonb_set(jsonb_set(value, '{company_name}', '\"FORTRANS SARL\"'), '{email}', '\"facturation@fortrans.cm\"')");
    expect(sql).toContain("(now() AT TIME ZONE 'Africa/Douala')::date");
    // Seulement si l'identité en vigueur est encore l'exemple au nom de SOBRO : une vraie identité saisie n'est jamais touchée.
    expect(sql).toContain("value->>'company_name' = 'SOBRO SARL' AND (value->>'is_example')::boolean IS TRUE");
  });

  it('renames the catalogue item only while it has never been used', async () => {
    const sql = await run('up');
    expect(sql).toContain(
      `UPDATE billing_items SET code = 'FRAIS_DOSSIER_FORTRANS', label = 'Frais de dossier FORTRANS', label_key = '${textKey('Frais de dossier FORTRANS')}' WHERE code = 'FRAIS_DOSSIER_SOBRO' AND locked_at IS NULL;`
    );
  });
});

describe('20261109000001_company_name_fortrans — down', () => {
  it('gives the item its former name back, and adds back the former example identity (settings are append-only)', async () => {
    const sql = await run('down');
    expect(sql).toContain(
      `UPDATE billing_items SET code = 'FRAIS_DOSSIER_SOBRO', label = 'Frais de dossier SOBRO', label_key = '${textKey('Frais de dossier SOBRO')}' WHERE code = 'FRAIS_DOSSIER_FORTRANS' AND locked_at IS NULL;`
    );
    expect(sql).toContain("jsonb_set(jsonb_set(value, '{company_name}', '\"SOBRO SARL\"'), '{email}', '\"facturation@sobro.cm\"')");
    expect(sql).toContain("value->>'company_name' = 'FORTRANS SARL' AND (value->>'is_example')::boolean IS TRUE");
  });
});
