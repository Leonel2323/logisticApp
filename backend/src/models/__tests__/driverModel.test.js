jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const driverModel = require('../driverModel');

const INSERT = /^insert into "drivers"/;
const UPDATE = /^update "drivers"/;

afterEach(() => {
  db.fake.reset();
});

describe('driverModel — téléphone au format E.164', () => {
  it.each([
    ['699 00 11 22', '+237699001122'],
    ['+237 699-00-11-22', '+237699001122'],
    ['00237 699001122', '+237699001122'],
  ])('stores "%s" as %s on creation', async (raw, e164) => {
    db.fake.when(INSERT, [{ id: 1, phone: e164 }]);

    await driverModel.create({ first_name: 'Jean', last_name: 'Mbarga', phone: raw });

    expect(db.fake.find(INSERT)[0].bindings).toContain(e164);
  });

  it('stores an empty phone as null', async () => {
    db.fake.when(INSERT, [{ id: 1, phone: null }]);

    await driverModel.create({ first_name: 'Jean', last_name: 'Mbarga', phone: '   ' });

    const insert = db.fake.find(INSERT)[0];
    expect(insert.sql).toMatch(/"phone"/);
    expect(insert.bindings).toContain(null);
  });

  it('refuses an unreadable phone (400) instead of storing or truncating it', async () => {
    await expect(driverModel.create({ first_name: 'Jean', last_name: 'Mbarga', phone: '12' })).rejects.toMatchObject({
      status: 400,
      message: expect.stringMatching(/^Numéro de téléphone invalide : "12"\. Formats acceptés : /),
    });
    expect(db.fake.find(INSERT)).toHaveLength(0);
  });

  it('normalizes the phone on update', async () => {
    db.fake.when(UPDATE, [{ id: 4, phone: '+237677001122' }]);

    await driverModel.update(4, { phone: '677 00 11 22' });

    expect(db.fake.find(UPDATE)[0].bindings).toEqual(['+237677001122', 4]);
  });

  it('leaves a payload without phone unchanged', async () => {
    db.fake.when(UPDATE, [{ id: 4 }]);

    await driverModel.update(4, { first_name: 'Paul' });

    expect(db.fake.find(UPDATE)[0].sql).not.toMatch(/phone/);
  });

  it('returns the full E.164 number, never truncated', async () => {
    db.fake.when(/from "drivers"/, [{ id: 4, phone: '+237699001122' }]);

    const driver = await driverModel.findById(4);

    expect(driver.phone).toBe('+237699001122');
  });
});
