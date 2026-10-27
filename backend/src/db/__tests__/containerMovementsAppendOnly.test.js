const fs = require('fs');
const path = require('path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const MIGRATION = read('migrations/20261016000002_container_movements_append_only.js');
const SEED = read('seeds/01_demo_data.js');
const RESET_SETTING = 'sobro.allow_history_reset';

describe('container_movements en ajout seul', () => {
  it('protects the table against DELETE, UPDATE and TRUNCATE', () => {
    expect(MIGRATION).toMatch(/BEFORE INSERT OR UPDATE OR DELETE ON container_movements/);
    expect(MIGRATION).toMatch(/BEFORE TRUNCATE ON container_movements/);
  });

  it('lets the demo seed reset the history only when its transaction says so', () => {
    expect(MIGRATION).toContain(`current_setting('${RESET_SETTING}', true) = 'on'`);

    const declare = SEED.indexOf(`set_config('${RESET_SETTING}', 'on', true)`);
    // Le seed ne vide que l'historique de ses propres conteneurs (jamais celui des données réelles).
    const wipe = SEED.search(/trx\('container_movements'\)\s*\.whereIn\('container_id', [^)]+\)\s*\.del\(\)/);
    expect(declare).toBeGreaterThan(-1);
    expect(wipe).toBeGreaterThan(declare);
  });
});
