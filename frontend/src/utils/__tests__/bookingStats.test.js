import { describe, expect, it } from 'vitest';
import {
  applyProcessedContainer,
  markContainerProcessedInList,
  markContainerUnprocessedInList,
  revertProcessedContainer,
} from '../bookingStats';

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

  it('moves a waiting booking to « en cours »: the treatment has started', () => {
    const base = stats({ status: 'en_attente' });
    base.details[0] = { type: '40FT', qte_bk: 3, qte_enl: 0, solde: 3, pct: 0 };
    base.total = { qte_bk: 6, qte_enl: 3, solde: 3, pct: 50 };

    expect(applyProcessedContainer(base, '40FT').booking.status).toBe('en_cours');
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

    // Traité = sorti : le statut et le dernier mouvement suivent.
    expect(next.containers).toEqual([
      { id: 1, is_processed: false },
      { id: 2, is_processed: true, status: 'traite', last_movement_type: 'OUT' },
    ]);
    expect(next.pagination).toBe(list.pagination);
    expect(list.containers[1].is_processed).toBe(false);
  });

  it('ignores an empty cache', () => {
    expect(markContainerProcessedInList(undefined, 2)).toBeUndefined();
  });
});

describe('revertProcessedContainer (annulation d\'un traitement)', () => {
  const closed = () => ({
    booking: { id: 101, status: 'cloture', end_date: '2026-12-31' },
    details: [
      { type: '40FT', qte_bk: 2, qte_enl: 2, solde: 0, pct: 100 },
      { type: '20FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
      { type: '10FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
    ],
    total: { qte_bk: 2, qte_enl: 2, solde: 0, pct: 100 },
    alerts: { is_late: false, is_almost_done: false, is_empty: false },
  });

  it('moves one container of the type back from QTE_ENL to SOLDE and reopens the booking', () => {
    const next = revertProcessedContainer(closed(), '40FT', '2026-10-10');

    expect(next.details[0]).toEqual({ type: '40FT', qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 });
    expect(next.total).toEqual({ qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 });
    // Un conteneur reste traité : le traitement a commencé.
    expect(next.booking.status).toBe('en_cours');
    expect(next.alerts).toMatchObject({ is_late: false, is_almost_done: false });
  });

  it('puts the booking back « en attente » when nothing else is treated', () => {
    const base = closed();
    base.details[0] = { type: '40FT', qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 };
    base.total = { qte_bk: 2, qte_enl: 1, solde: 1, pct: 50 };

    expect(revertProcessedContainer(base, '40FT', '2026-10-10').booking.status).toBe('en_attente');
  });

  it('marks the booking late again when its end date is past (Douala date given)', () => {
    const next = revertProcessedContainer(closed(), '40FT', '2027-01-15');

    expect(next.booking.status).toBe('retard');
    expect(next.alerts.is_late).toBe(true);
  });

  it('keeps « presque terminé » when 80 % or more is still done', () => {
    const base = closed();
    base.details[0] = { type: '40FT', qte_bk: 10, qte_enl: 10, solde: 0, pct: 100 };
    base.total = { qte_bk: 10, qte_enl: 10, solde: 0, pct: 100 };

    expect(revertProcessedContainer(base, '40FT', '2026-10-10').alerts.is_almost_done).toBe(true);
  });

  it('returns the stats unchanged when nothing of that type is processed', () => {
    const base = closed();
    expect(revertProcessedContainer(base, '20FT', '2026-10-10')).toBe(base);
    expect(revertProcessedContainer(undefined, '40FT', '2026-10-10')).toBeUndefined();
  });
});

describe('markContainerUnprocessedInList', () => {
  it('sets the container back to unprocessed, without touching the others', () => {
    const list = { containers: [{ id: 1, is_processed: true }, { id: 2, is_processed: true }], pagination: {} };

    // Traitement annulé : le conteneur est de nouveau sur le parc, en attente.
    expect(markContainerUnprocessedInList(list, 2).containers).toEqual([
      { id: 1, is_processed: true },
      { id: 2, is_processed: false, status: 'en_attente', last_movement_type: 'IN' },
    ]);
    expect(markContainerUnprocessedInList(undefined, 2)).toBeUndefined();
  });
});
