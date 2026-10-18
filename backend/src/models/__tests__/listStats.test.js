// Indicateurs des listes Bookings, Conteneurs et Clients (cartes de filtrage) : un seul
// aller-retour chacun, comptes complétés de zéros, mêmes périmètres que les listes.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const bookingModel = require('../bookingModel');
const containerModel = require('../containerModel');
const clientModel = require('../clientModel');

afterEach(() => {
  db.fake.reset();
});

describe('bookingModel.getListStats', () => {
  it('counts active bookings by computed status, with the containers still to process', async () => {
    db.fake.when(/group by "s"\."status"/, [
      { status: 'en_cours', count: 12, remaining: 30 },
      { status: 'retard', count: 3, remaining: 7 },
      { status: 'cloture', count: 20, remaining: 0 },
    ]);

    const stats = await bookingModel.getListStats();

    expect(stats).toEqual({
      total: 35,
      by_status: { en_cours: 12, retard: 3, cloture: 20 },
      remaining_containers: 37,
      late_containers: 7,
    });
    const [query] = db.fake.find(/group by "s"\."status"/);
    // Même périmètre que la liste : bookings non supprimés, statut calculé comme partout.
    expect(query.sql).toMatch(/"b"\."deleted_at" is null/);
    expect(query.sql).toMatch(/THEN 'cloture'/);
    expect(query.sql).toMatch(/FILTER \(WHERE x\.is_processed\)/);
    expect(query.sql).toMatch(/b\.planned_quantity/);
    expect(db.fake.sql()).toHaveLength(1);
  });

  it('returns zeros when there is no booking', async () => {
    expect(await bookingModel.getListStats()).toEqual({
      total: 0,
      by_status: { en_cours: 0, retard: 0, cloture: 0 },
      remaining_containers: 0,
      late_containers: 0,
    });
  });
});

describe('containerModel.getListStats', () => {
  it('counts containers by state, with those still to process', async () => {
    db.fake.when(/group by "state"/, [
      { state: 'PLEIN', count: 40, pending: 9 },
      { state: 'VIDE', count: 15, pending: 2 },
    ]);

    const stats = await containerModel.getListStats();

    expect(stats).toEqual({ total: 55, by_state: { PLEIN: 40, VIDE: 15 }, pending: 11 });
    const [query] = db.fake.find(/group by "state"/);
    expect(query.sql).toMatch(/from "containers"/);
    expect(query.sql).toMatch(/filter \(where not is_processed\)/i);
  });

  it('returns zeros when there is no container', async () => {
    expect(await containerModel.getListStats()).toEqual({ total: 0, by_state: { PLEIN: 0, VIDE: 0 }, pending: 0 });
  });
});

describe('clientModel.getListStats', () => {
  it('counts clients by type', async () => {
    db.fake.when(/group by "type"/, [
      { type: 'imp_exp', count: 50 },
      { type: 'particulier', count: 4 },
    ]);

    const stats = await clientModel.getListStats();

    expect(stats).toEqual({ total: 54, by_type: { intermediaire: 0, imp_exp: 50, hinterland: 0, particulier: 4 } });
    expect(db.fake.find(/group by "type"/)[0].sql).toMatch(/from "clients"/);
  });

  it('keeps the total equal to the list, even with a type unknown to the application', async () => {
    db.fake.when(/group by "type"/, [{ type: 'autre', count: 2 }, { type: 'imp_exp', count: 1 }]);

    expect(await clientModel.getListStats()).toEqual({ total: 3, by_type: { intermediaire: 0, imp_exp: 1, hinterland: 0, particulier: 0 } });
  });
});
