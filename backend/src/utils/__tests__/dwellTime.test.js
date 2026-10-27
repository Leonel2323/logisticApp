const { computeDwell } = require('../dwellTime');

const NOW = new Date('2026-10-20T12:00:00Z');
const move = (id, type, at, extra = {}) => ({ id, seq: id, movement_type: type, movement_datetime: at, cancelled_at: null, source: 'app', ...extra });

describe('computeDwell — temps de séjour : du premier IN au dernier OUT', () => {
  it('runs from the arrival while the container is on the yard', () => {
    const dwell = computeDwell([move(1, 'IN', '2026-10-18T12:00:00Z')], { now: NOW, processed: false });

    expect(dwell).toEqual({ started_at: '2026-10-18T12:00:00Z', ended_at: null, minutes: 2880, state: 'on_yard', reconstructed: false });
  });

  it('stops at the last exit, final once the container is processed', () => {
    const movements = [move(1, 'IN', '2026-10-01T08:00:00Z'), move(2, 'OUT', '2026-10-03T10:30:00Z')];

    expect(computeDwell(movements, { now: NOW, processed: true })).toMatchObject({
      started_at: '2026-10-01T08:00:00Z',
      ended_at: '2026-10-03T10:30:00Z',
      minutes: 2 * 1440 + 150,
      state: 'final',
    });
    // Sorti sans être traité : il peut revenir, la durée est provisoire.
    expect(computeDwell(movements, { now: NOW, processed: false }).state).toBe('provisional');
  });

  it('counts from the FIRST arrival to the LAST exit across returns, whatever the order received', () => {
    const movements = [
      move(4, 'OUT', '2026-10-10T08:00:00Z'),
      move(3, 'IN', '2026-10-06T08:00:00Z'),
      move(2, 'OUT', '2026-10-04T08:00:00Z'),
      move(1, 'IN', '2026-10-01T08:00:00Z'),
    ];
    expect(computeDwell(movements, { now: NOW, processed: true })).toMatchObject({ minutes: 9 * 1440, ended_at: '2026-10-10T08:00:00Z' });
  });

  it('runs again after a return to the yard', () => {
    const movements = [move(1, 'IN', '2026-10-19T12:00:00Z'), move(2, 'OUT', '2026-10-19T18:00:00Z'), move(3, 'IN', '2026-10-20T06:00:00Z')];
    expect(computeDwell(movements, { now: NOW, processed: false })).toMatchObject({ ended_at: null, minutes: 1440, state: 'on_yard' });
  });

  it('ignores cancelled movements (a cancelled exit never ends the stay)', () => {
    const movements = [move(1, 'IN', '2026-10-19T12:00:00Z'), move(2, 'OUT', '2026-10-19T13:00:00Z', { cancelled_at: '2026-10-19T14:00:00Z' })];
    expect(computeDwell(movements, { now: NOW, processed: false })).toMatchObject({ state: 'on_yard', ended_at: null, minutes: 1440 });
  });

  it('flags the dates rebuilt by the migration', () => {
    const movements = [move(1, 'IN', '2026-10-01T08:00:00Z', { source: 'migration' }), move(2, 'OUT', '2026-10-01T08:00:00Z', { source: 'migration' })];
    expect(computeDwell(movements, { now: NOW, processed: true })).toMatchObject({ minutes: 0, reconstructed: true });
  });

  it('never returns a negative duration, and accepts Date values', () => {
    const movements = [move(1, 'IN', new Date('2026-10-02T08:00:00Z')), move(2, 'OUT', new Date('2026-10-01T08:00:00Z'))];
    expect(computeDwell(movements, { now: NOW, processed: true })).toMatchObject({ minutes: 0, started_at: '2026-10-02T08:00:00.000Z' });
  });

  it('has nothing to measure without an active arrival', () => {
    expect(computeDwell([], { now: NOW })).toBeNull();
    expect(computeDwell(undefined, { now: NOW })).toBeNull();
    expect(computeDwell([move(1, 'OUT', '2026-10-01T08:00:00Z')], { now: NOW })).toBeNull();
  });
});
