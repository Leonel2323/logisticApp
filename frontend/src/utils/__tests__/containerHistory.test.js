import { describe, expect, it } from 'vitest';
import { dwellCaption, movementKinds } from '../containerHistory';

const move = (id, seq, type, cancelled = false) => ({ id, seq, movement_type: type, movement_datetime: `2026-10-${10 + id}T08:00:00Z`, cancelled_at: cancelled ? '2026-10-30T08:00:00Z' : null });

describe('movementKinds', () => {
  it('calls the first active IN the arrival, the later ones returns, every OUT an exit (same rule as the server)', () => {
    // Le plus récent d'abord, comme la fiche.
    const kinds = movementKinds([move(5, 4, 'OUT', true), move(4, 3, 'IN'), move(3, 2, 'OUT'), move(2, 2, 'OUT', true), move(1, 1, 'IN')]);
    expect(Object.fromEntries(kinds)).toEqual({ 1: 'arrival', 2: 'exit', 3: 'exit', 4: 'return', 5: 'exit' });
  });

  it('copes with an empty history', () => {
    expect(movementKinds(undefined).size).toBe(0);
  });
});

describe('dwellCaption', () => {
  const t = (key, values) => `${key} ${JSON.stringify(values ?? {})}`;

  it('tells the state of the dwell time, with its dates at the Douala time', () => {
    expect(dwellCaption(null, t)).toBe('dwell.none {}');
    expect(dwellCaption({ state: 'on_yard', started_at: '2026-10-14T07:30:00Z' }, t)).toBe('dwell.on_yard {"date":"14/10/2026 08:30"}');
    expect(dwellCaption({ state: 'provisional', ended_at: '2026-10-15T09:00:00Z' }, t)).toBe('dwell.provisional {"date":"15/10/2026 10:00"}');
    expect(dwellCaption({ state: 'final', started_at: '2026-10-14T07:30:00Z', ended_at: '2026-10-15T09:00:00Z' }, t)).toBe(
      'dwell.final {"from":"14/10/2026 08:30","to":"15/10/2026 10:00"}'
    );
  });
});
