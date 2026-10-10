import { describe, expect, it } from 'vitest';
import { applyProcessedContainer, markContainerProcessedInList } from '../bookingStats';

function stats({ status = 'en_cours', is_late = false } = {}) {
  return {
    booking: { id: 101, booking_number: 'BK0001', status },
    details: [
      { type: '40FT', qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 },
      { type: '20FT', qte_bk: 3, qte_enl: 3, solde: 0, pct: 100 },
      { type: '10FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
    ],
    total: { qte_bk: 5, qte_enl: 4, solde: 1, pct: 80 },
    alerts: { is_late, is_almost_done: true, is_empty: false },
  };
}

describe('applyProcessedContainer', () => {
  it('moves one container of the given type from SOLDE to QTE_ENL', () => {
    const next = applyProcessedContainer(stats(), '40FT');

    expect(next.details[0]).toEqual({ type: '40FT', qte_bk: 2, qte_enl: 2, solde: 0, pct: 100 });
    expect(next.total).toEqual({ qte_bk: 5, qte_enl: 5, solde: 0, pct: 100 });
  });

  it('closes the booking and clears the alerts when the balance reaches 0', () => {
    const next = applyProcessedContainer(stats({ status: 'retard', is_late: true }), '40FT');

    expect(next.booking.status).toBe('cloture');
    expect(next.alerts).toEqual({ is_late: false, is_almost_done: false, is_empty: false });
  });

  it('keeps the status and the late alert while containers remain', () => {
    const base = stats({ status: 'retard', is_late: true });
    base.details[0] = { type: '40FT', qte_bk: 3, qte_enl: 1, solde: 2, pct: 33 };
    base.total = { qte_bk: 6, qte_enl: 4, solde: 2, pct: 67 };
    base.alerts.is_almost_done = false;

    const next = applyProcessedContainer(base, '40FT');

    expect(next.total).toEqual({ qte_bk: 6, qte_enl: 5, solde: 1, pct: 83 });
    expect(next.booking.status).toBe('retard');
    expect(next.alerts).toEqual({ is_late: true, is_almost_done: true, is_empty: false });
  });

  it('does not change anything if that type has no remaining container', () => {
    const base = stats();

    expect(applyProcessedContainer(base, '20FT')).toBe(base);
  });

  it('does not mutate the cached object', () => {
    const base = stats();
    const copy = structuredClone(base);

    applyProcessedContainer(base, '40FT');

    expect(base).toEqual(copy);
  });
});

describe('markContainerProcessedInList', () => {
  it('marks only the given container as processed', () => {
    const list = {
      containers: [
        { id: 1, is_processed: false },
        { id: 2, is_processed: false },
      ],
      pagination: { total: 2 },
    };

    const next = markContainerProcessedInList(list, 2);

    expect(next.containers).toEqual([
      { id: 1, is_processed: false },
      { id: 2, is_processed: true },
    ]);
    expect(next.pagination).toBe(list.pagination);
    expect(list.containers[1].is_processed).toBe(false);
  });

  it('ignores an empty cache', () => {
    expect(markContainerProcessedInList(undefined, 2)).toBeUndefined();
  });
});
