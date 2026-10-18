const fs = require('fs');
const path = require('path');
const { IMPORT_FILE_KINDS, IMPORT_FILE_STATUSES, IMPORT_FILE_MAX_BYTES, IMPORT_FILE_MIME_TYPES } = require('../importFiles');
const { MAX_FILE_SIZE } = require('../../middlewares/uploadExcel');

const MIGRATION = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261024000001_create_import_files.js'), 'utf8');
const list = (name) => MIGRATION.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));

describe('import file constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(IMPORT_FILE_KINDS)).toBe(true);
    expect(Object.isFrozen(IMPORT_FILE_STATUSES)).toBe(true);
  });

  it('match the CHECK constraints of the migration', () => {
    expect(list('KINDS')).toEqual([...IMPORT_FILE_KINDS]);
    expect(list('STATUSES')).toEqual([...IMPORT_FILE_STATUSES]);
    expect(MIGRATION).toContain('const MAX_SIZE_BYTES = 5 * 1024 * 1024;');
    expect(IMPORT_FILE_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it('keep every accepted upload storable (same 5 Mo limit as the upload)', () => {
    expect(IMPORT_FILE_MAX_BYTES).toBe(MAX_FILE_SIZE);
  });

  it('give each kind its download type', () => {
    expect(Object.keys(IMPORT_FILE_MIME_TYPES)).toEqual([...IMPORT_FILE_KINDS]);
  });
});
