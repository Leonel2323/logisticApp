const fs = require('fs');
const path = require('path');
const { CLIENT_TYPES, DEFAULT_CLIENT_TYPE } = require('../clientTypes');

// La migration fige les valeurs autorisées en base : les constantes ne doivent pas en dériver.
const MIGRATION = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261022000002_clients_categories.js'), 'utf8');
const listed = (name) => MIGRATION.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));

describe('client categories', () => {
  it('are the four business categories, in this order', () => {
    expect(CLIENT_TYPES).toEqual(['intermediaire', 'imp_exp', 'hinterland', 'particulier']);
    expect(Object.isFrozen(CLIENT_TYPES)).toBe(true);
  });

  it('match the CHECK constraint of the migration', () => {
    expect(listed('CATEGORIES')).toEqual([...CLIENT_TYPES]);
  });

  it('default to a valid category (former « client » type)', () => {
    expect(CLIENT_TYPES).toContain(DEFAULT_CLIENT_TYPE);
    expect(MIGRATION).toMatch(/client: 'imp_exp'/);
  });

  it('map every former type to a category, so that no client is left without one', () => {
    const mapping = MIGRATION.match(/const MAPPING = \{([^}]+)\}/)[1];
    listed('PREVIOUS_TYPES').forEach((type) => {
      const target = new RegExp(`${type}: '([a-z_]+)'`).exec(mapping)?.[1];
      expect(CLIENT_TYPES).toContain(target);
    });
  });
});
