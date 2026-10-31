const fs = require('fs');
const path = require('path');
const C = require('../exports');
const { PERMISSIONS } = require('../../config/permissions');
const { LANGUAGES } = require('../languages');

const MIGRATION = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261030000001_user_exports.js'), 'utf8');
// Dernière version de la liste des modules (contrainte user_exports_module_check remplacée).
const LATEST_MODULES = require('../../db/migrations/20261105000001_remove_fuel');
const list = (name, source = MIGRATION) => source.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));

describe('export constants', () => {
  it('cannot be modified at runtime', () => {
    [C.EXPORT_MODULES, C.EXPORT_PERMISSIONS, C.EXPORT_FORMATS, C.EXPORT_MIME_TYPES].forEach((value) => expect(Object.isFrozen(value)).toBe(true));
  });

  it('match the CHECK constraints of the migration', () => {
    expect(LATEST_MODULES.EXPORT_MODULES).toEqual([...C.EXPORT_MODULES]);
    expect(list('FORMATS')).toEqual([...C.EXPORT_FORMATS]);
    expect(list('LANGUAGES')).toEqual([...LANGUAGES]);
    expect(MIGRATION).toContain('const MAX_BYTES = 20 * 1024 * 1024;');
    expect(C.MAX_EXPORT_BYTES).toBe(20 * 1024 * 1024);
    expect(MIGRATION).toContain(`const NAME_MAX = ${C.EXPORT_NAME_MAX};`);
  });

  it('give every module the read permission of its screen, and every format its download type', () => {
    expect(Object.keys(C.EXPORT_PERMISSIONS)).toEqual([...C.EXPORT_MODULES]);
    Object.values(C.EXPORT_PERMISSIONS).forEach((permission) => expect(PERMISSIONS).toHaveProperty([permission]));
    expect(Object.keys(C.EXPORT_MIME_TYPES)).toEqual([...C.EXPORT_FORMATS]);
  });
});
