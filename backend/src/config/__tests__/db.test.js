// Aucune connexion : seule la configuration des types de node-pg est testée.
jest.mock('knex', () => jest.fn(() => ({})));

const { types } = require('pg');

require('../db');

describe('types PostgreSQL', () => {
  it('returns DATE columns as "YYYY-MM-DD", never shifted by the server time zone', () => {
    const parseDate = types.getTypeParser(types.builtins.DATE);

    expect(parseDate('2026-10-06')).toBe('2026-10-06');
  });

  it('keeps timestamps (timestamptz) as Date objects', () => {
    const parseTimestamp = types.getTypeParser(types.builtins.TIMESTAMPTZ);

    expect(parseTimestamp('2026-10-08 18:40:47.609+00')).toEqual(new Date('2026-10-08T18:40:47.609Z'));
  });
});
