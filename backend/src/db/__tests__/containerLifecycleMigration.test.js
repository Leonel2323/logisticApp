// Migration du cycle de vie des conteneurs : arrivée (IN) et sortie (OUT), statut, séquence.
// Le SQL est vérifié sur un Knex simulé (aucune base) ; le comportement réel est contrôlé à part,
// sur la base de développement, dans une transaction annulée.
const migration = require('../migrations/20261026000001_container_lifecycle');
const constants = require('../../constants/containers');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

/**
 * Knex simulé : enregistre chaque instruction (raw), dans l'ordre. `answers` donne, pour une
 * requête de contrôle, les lignes renvoyées (motif → lignes) ; sans règle, aucune anomalie.
 */
function fakeKnex(answers = []) {
  const statements = [];
  const raw = jest.fn(async (sql, bindings) => {
    const text = squash(sql);
    statements.push(text);
    const rule = answers.find(({ pattern }) => pattern.test(text));
    return { rows: rule ? rule.rows : [{ count: 0 }] };
  });
  return { statements, raw, schema: { raw } };
}

const indexOf = (knex, pattern) => knex.statements.findIndex((sql) => pattern.test(sql));

describe('20261026000001_container_lifecycle — up', () => {
  it('checks the existing data first and stops before any change when it is inconsistent', async () => {
    const knex = fakeKnex([{ pattern: /processed_without_in/, rows: [{ count: 2 }] }]);

    await expect(migration.up(knex)).rejects.toThrow(/2 conteneur\(s\) traité\(s\) sans mouvement IN actif/);
    expect(knex.statements.some((sql) => /ALTER TABLE|UPDATE |INSERT /.test(sql))).toBe(false);
  });

  it.each([
    ['an unprocessed container with an active movement', /unprocessed_with_movement/, /conteneur\(s\) non traité\(s\) avec un mouvement actif/],
    ['a movement that is not an IN', /movements_not_in/, /mouvement\(s\) qui ne sont pas des IN/],
  ])('stops on %s', async (_label, pattern, message) => {
    const knex = fakeKnex([{ pattern, rows: [{ count: 1 }] }]);
    await expect(migration.up(knex)).rejects.toThrow(message);
    expect(knex.statements.some((sql) => /ALTER TABLE|UPDATE |INSERT /.test(sql))).toBe(false);
  });

  it('lifts the append-only protection for this transaction only', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const lift = knex.statements.find((sql) => /sobro\.allow_history_reset/.test(sql));
    expect(lift).toBe("SELECT set_config('sobro.allow_history_reset', 'on', true)");
    // « true » = limité à la transaction de la migration.
    expect(indexOf(knex, /sobro\.allow_history_reset/)).toBeLessThan(indexOf(knex, /UPDATE container_movements/));
  });

  it('turns every former processing IN into an OUT, the second step of the cycle', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const convert = knex.statements.find((sql) => /^UPDATE container_movements SET movement_type = 'OUT'/.test(sql));
    expect(convert).toBe("UPDATE container_movements SET movement_type = 'OUT', seq = 2 WHERE movement_type = 'IN'");
  });

  it('rebuilds an arrival IN for every container, never later than its first exit', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const insert = knex.statements.find((sql) => /^INSERT INTO container_movements/.test(sql));
    expect(insert).toMatch(/SELECT c\.id, 'IN'/);
    expect(insert).toMatch(/LEAST\(COALESCE\(c\.arrival_datetime, c\.created_at, now\(\)\), m\.first_out\)/);
    expect(insert).toMatch(/c\.created_by, 1, 'migration'/);
    // Les sorties existantes sont réécrites avant la création des arrivées.
    expect(indexOf(knex, /^UPDATE container_movements SET movement_type = 'OUT'/)).toBeLessThan(
      indexOf(knex, /^INSERT INTO container_movements/)
    );
  });

  it('adds the status and the last movement type, backfilled from the processing flag', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const all = knex.statements.join('\n');
    expect(all).toMatch(/ALTER TABLE containers ADD COLUMN status varchar\(20\) NOT NULL DEFAULT 'en_attente'/);
    expect(all).toMatch(/ADD COLUMN last_movement_type varchar\(3\) NOT NULL DEFAULT 'IN'/);
    expect(all).toMatch(/UPDATE containers SET status = 'traite', last_movement_type = 'OUT' WHERE is_processed/);
  });

  it('does not touch updated_at while backfilling (the activity feed keeps its dates)', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const disable = indexOf(knex, /DISABLE TRIGGER trg_containers_updated_at/);
    const backfill = indexOf(knex, /^UPDATE containers SET status = 'traite'/);
    const enable = indexOf(knex, /ENABLE TRIGGER trg_containers_updated_at/);
    expect(disable).toBeGreaterThan(-1);
    expect(disable).toBeLessThan(backfill);
    expect(backfill).toBeLessThan(enable);
  });

  it('enforces the rules in the database, not only in the application', async () => {
    const knex = fakeKnex();
    await migration.up(knex);
    const all = knex.statements.join('\n');

    expect(all).toMatch(/containers_status_check CHECK \(status IN \('en_attente', 'en_cours', 'traite'\)\)/);
    expect(all).toMatch(/containers_last_movement_check CHECK \(last_movement_type IN \('IN', 'OUT'\)\)/);
    // Seul un conteneur dont le dernier mouvement est une sortie peut être traité.
    expect(all).toMatch(/containers_treated_requires_out CHECK \(status <> 'traite' OR last_movement_type = 'OUT'\)/);
    // L'indicateur historique reste cohérent avec le statut.
    expect(all).toMatch(/containers_processed_matches_status CHECK \(is_processed = \(status = 'traite'\)\)/);
    expect(all).toMatch(/container_movements_source_check CHECK \(source IN \('app', 'import', 'migration'\)\)/);
    // Arrivée = séquence impaire, sortie = séquence paire.
    expect(all).toMatch(/container_movements_seq_check CHECK \(seq >= 1 AND \(\(movement_type = 'IN'\) = \(seq % 2 = 1\)\)\)/);
  });

  it('replaces the single-IN index by one active movement per step of the cycle', async () => {
    const knex = fakeKnex();
    await migration.up(knex);
    const all = knex.statements.join('\n');

    expect(all).toMatch(/DROP INDEX IF EXISTS uq_container_movements_active_in/);
    expect(all).toMatch(
      /CREATE UNIQUE INDEX uq_container_movements_active_seq ON container_movements \(container_id, seq\) WHERE cancelled_at IS NULL/
    );
    expect(all).toMatch(/CREATE INDEX idx_containers_status ON containers \(status\)/);
    // L'ancien index disparaît avant la création des arrivées : deux IN actifs n'y seraient plus uniques.
    expect(indexOf(knex, /DROP INDEX IF EXISTS uq_container_movements_active_in/)).toBeLessThan(
      indexOf(knex, /^INSERT INTO container_movements/)
    );
  });

  it('keeps the new columns of a movement immutable (append-only trigger)', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const fn = knex.statements.find((sql) => /CREATE OR REPLACE FUNCTION container_movements_append_only/.test(sql));
    expect(fn).toMatch(/NEW\.seq IS DISTINCT FROM OLD\.seq/);
    expect(fn).toMatch(/NEW\.source IS DISTINCT FROM OLD\.source/);
    // Les protections d'avant restent.
    expect(fn).toMatch(/suppression interdite/);
    expect(fn).toMatch(/NEW\.movement_datetime IS DISTINCT FROM OLD\.movement_datetime/);
  });

  it('verifies the result and rolls back when the data does not add up', async () => {
    const knex = fakeKnex([{ pattern: /containers_without_single_arrival/, rows: [{ count: 3 }] }]);
    await expect(migration.up(knex)).rejects.toThrow(/3 conteneur\(s\) sans exactement une arrivée active/);
  });

  it.each([
    ['a processed container without an active exit', /processed_without_out/, /traité\(s\) sans sortie active/],
    ['an unprocessed container with an active exit', /unprocessed_with_out/, /non traité\(s\) avec une sortie active/],
  ])('verifies %s', async (_label, pattern, message) => {
    const knex = fakeKnex([{ pattern, rows: [{ count: 1 }] }]);
    await expect(migration.up(knex)).rejects.toThrow(message);
  });
});

describe('20261026000001_container_lifecycle — down', () => {
  it('refuses to go back once a container is in progress or has come back (not representable before)', async () => {
    const knex = fakeKnex([{ pattern: /beyond_old_model/, rows: [{ count: 4 }] }]);

    await expect(migration.down(knex)).rejects.toThrow(/Rollback impossible : 4 conteneur\(s\)/);
    expect(knex.statements.some((sql) => /DROP |ALTER TABLE|DELETE /.test(sql))).toBe(false);
  });

  it('restores the former model: arrivals removed, exits turned back into IN, columns dropped', async () => {
    const knex = fakeKnex();
    await migration.down(knex);
    const all = knex.statements.join('\n');

    expect(all).toMatch(/set_config\('sobro\.allow_history_reset', 'on', true\)/);
    expect(all).toMatch(/DELETE FROM container_movements WHERE movement_type = 'IN'/);
    expect(all).toMatch(/UPDATE container_movements SET movement_type = 'IN' WHERE movement_type = 'OUT'/);
    expect(all).toMatch(/DROP INDEX IF EXISTS uq_container_movements_active_seq/);
    expect(all).toMatch(/CREATE UNIQUE INDEX uq_container_movements_active_in ON container_movements \(container_id\) WHERE movement_type = 'IN' AND cancelled_at IS NULL/);
    expect(all).toMatch(/ALTER TABLE container_movements DROP COLUMN seq, DROP COLUMN source/);
    expect(all).toMatch(/ALTER TABLE containers DROP COLUMN status, DROP COLUMN last_movement_type/);
  });

  it('puts the former append-only trigger back', async () => {
    const knex = fakeKnex();
    await migration.down(knex);
    const fn = knex.statements.find((sql) => /CREATE OR REPLACE FUNCTION container_movements_append_only/.test(sql));
    expect(fn).not.toMatch(/NEW\.seq IS DISTINCT/);
    expect(fn).toMatch(/NEW\.movement_datetime IS DISTINCT FROM OLD\.movement_datetime/);
  });
});

describe('constants', () => {
  it('match the CHECK constraints written by the migration', async () => {
    const knex = fakeKnex();
    await migration.up(knex);
    const all = knex.statements.join('\n');

    const listIn = (name) => all.match(new RegExp(`${name} CHECK \\((?:\\w+) IN \\(([^)]+)\\)\\)`))[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));
    expect(listIn('containers_status_check')).toEqual([...constants.CONTAINER_STATUSES]);
    expect(listIn('container_movements_source_check')).toEqual([...constants.MOVEMENT_SOURCES]);
  });

  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(constants.CONTAINER_STATUSES)).toBe(true);
    expect(Object.isFrozen(constants.MOVEMENT_TYPES)).toBe(true);
    expect(Object.isFrozen(constants.MOVEMENT_SOURCES)).toBe(true);
    expect(constants.DEFAULT_CONTAINER_STATUS).toBe('en_attente');
  });
});
