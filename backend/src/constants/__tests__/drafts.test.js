const fs = require('fs');
const path = require('path');
const { DRAFT_PERMISSIONS, DRAFT_RESOURCES, DRAFT_DATA_MAX_BYTES, DRAFT_LABEL_MAX } = require('../drafts');
const { PERMISSIONS } = require('../../config/permissions');

const MIGRATION = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261021000002_create_form_drafts.js'), 'utf8');
// Dernière version de la liste des formulaires (contrainte form_drafts_resource_check remplacée).
const LATEST_FORMS = require('../../db/migrations/20261101000001_billing_files');

describe('draft constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(DRAFT_PERMISSIONS)).toBe(true);
    expect(Object.isFrozen(DRAFT_RESOURCES)).toBe(true);
  });

  it('matches the CHECK constraints of the migration', () => {
    expect(LATEST_FORMS.DRAFT_FORMS).toEqual([...DRAFT_RESOURCES]);
    expect(Number(MIGRATION.match(/const DATA_MAX_BYTES = (\d+);/)[1])).toBe(DRAFT_DATA_MAX_BYTES);
    expect(Number(MIGRATION.match(/const LABEL_MAX = (\d+);/)[1])).toBe(DRAFT_LABEL_MAX);
  });

  it('only requires permissions that exist in the matrix', () => {
    Object.values(DRAFT_PERMISSIONS).forEach((permission) => expect(Object.keys(PERMISSIONS)).toContain(permission));
  });
});
