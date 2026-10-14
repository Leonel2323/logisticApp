const fs = require('fs');
const path = require('path');
const {
  CONTAINER_TYPES,
  CONTAINER_STATES,
  CONTAINER_CATEGORIES,
  DEFAULT_CONTAINER_CATEGORY,
} = require('../containers');

// La migration fige les valeurs autorisées en base : les constantes ne doivent pas en dériver.
const MIGRATION = fs.readFileSync(
  path.join(__dirname, '../../db/migrations/20261016000001_containers_category_40hc.js'),
  'utf8'
);

describe('container constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(CONTAINER_TYPES)).toBe(true);
    expect(Object.isFrozen(CONTAINER_STATES)).toBe(true);
    expect(Object.isFrozen(CONTAINER_CATEGORIES)).toBe(true);
  });

  it('lists the types in the order of the booking stats rows', () => {
    expect(CONTAINER_TYPES).toEqual(['40HC', '40FT', '20FT', '10FT']);
  });

  it('defaults to the standard category, which is allowed', () => {
    expect(CONTAINER_CATEGORIES).toContain(DEFAULT_CONTAINER_CATEGORY);
    expect(DEFAULT_CONTAINER_CATEGORY).toBe('standard');
  });

  it('matches the CHECK constraints of the migration', () => {
    const typeCheck = MIGRATION.match(/const TYPES = \[([^\]]+)\]/)[1];
    const categoryCheck = MIGRATION.match(/const CATEGORIES = \[([^\]]+)\]/)[1];

    expect(typeCheck.match(/'([^']+)'/g).map((v) => v.slice(1, -1))).toEqual([...CONTAINER_TYPES]);
    expect(categoryCheck.match(/'([^']+)'/g).map((v) => v.slice(1, -1))).toEqual([...CONTAINER_CATEGORIES]);
  });
});
