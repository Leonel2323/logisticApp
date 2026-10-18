const { changeTrail, diffRows } = require('../changes');

describe('diffRows', () => {
  it('keeps only the tracked fields whose value changed, as { from, to }', () => {
    const before = { id: 7, type: '20FT', state: 'PLEIN', merchandise: 'Cacao', updated_at: new Date('2026-10-01T08:00:00Z') };
    const after = { id: 7, type: '40HC', state: 'PLEIN', merchandise: null, updated_at: new Date('2026-10-18T08:00:00Z') };

    expect(diffRows(before, after, ['type', 'state', 'merchandise'])).toEqual({
      type: { from: '20FT', to: '40HC' },
      merchandise: { from: 'Cacao', to: null },
    });
  });

  it('compares instants, numbers and empty values by their meaning, not their form', () => {
    const before = { arrival_datetime: new Date('2026-10-18T07:39:00.000Z'), amount: '15000.00', email: '', year: 2019 };
    const after = { arrival_datetime: new Date('2026-10-18T07:39:00.000Z'), amount: 15000, email: null, year: 2019 };

    expect(diffRows(before, after, ['arrival_datetime', 'amount', 'email', 'year'])).toEqual({});
  });

  it('writes instants in ISO form (journal readable anywhere)', () => {
    const before = { arrival_datetime: new Date('2026-10-18T07:39:00.000Z') };
    const after = { arrival_datetime: new Date('2026-10-18T09:00:00.000Z') };

    expect(diffRows(before, after, ['arrival_datetime'])).toEqual({
      arrival_datetime: { from: '2026-10-18T07:39:00.000Z', to: '2026-10-18T09:00:00.000Z' },
    });
  });

  it('returns nothing to compare without both rows', () => {
    expect(diffRows(null, { type: '20FT' }, ['type'])).toEqual({});
    expect(diffRows({ type: '20FT' }, undefined, ['type'])).toEqual({});
  });
});

describe('changeTrail', () => {
  it('keeps the label, the author of the record and the changed fields', () => {
    const snapshots = { before: { id: 5, type: '20FT', created_by: 3 }, after: { id: 5, type: '40HC', created_by: 3 } };

    expect(changeTrail(snapshots, ['type'], 'MSCU1234567')).toEqual({
      label: 'MSCU1234567',
      created_by: 3,
      diff: { type: { from: '20FT', to: '40HC' } },
    });
  });

  it('keeps the label alone without snapshot, and no author when unknown', () => {
    expect(changeTrail(null, ['type'], 'MSCU1234567')).toEqual({ label: 'MSCU1234567' });
    expect(changeTrail({ before: { type: 'A' }, after: { type: 'A' } }, ['type'], 'X')).toEqual({ label: 'X', created_by: null, diff: {} });
  });
});
