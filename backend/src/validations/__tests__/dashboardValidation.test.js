const { period } = require('../dashboardValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate.
const run = (value) => period.validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => result.error?.details.map((detail) => detail.message) ?? [];

describe('dashboardValidation.period', () => {
  it('accepts no filter at all (the service then uses the last 30 days)', () => {
    const { error, value } = run({});
    expect(error).toBeUndefined();
    expect(value).toEqual({});
  });

  it('accepts a period, one bound or a single day, kept as AAAA-MM-JJ text', () => {
    expect(run({ date_from: '2026-10-01', date_to: '2026-10-10' }).value).toEqual({ date_from: '2026-10-01', date_to: '2026-10-10' });
    expect(run({ date_from: '2026-10-01' }).error).toBeUndefined();
    expect(run({ date_to: '2026-10-10' }).error).toBeUndefined();
    expect(run({ date_from: '2026-10-05', date_to: '2026-10-05' }).error).toBeUndefined();
  });

  it('allows a period that ends in the future', () => {
    expect(run({ date_from: '2026-10-01', date_to: '2027-03-01' }).error).toBeUndefined();
  });

  it('treats an empty value as absent (a hand-cleaned address never breaks the page)', () => {
    const { error, value } = run({ date_from: '', date_to: '' });
    expect(error).toBeUndefined();
    expect(value).toEqual({});
  });

  it('ignores unknown parameters', () => {
    expect(run({ date_from: '2026-10-01', page: 3, role: 'admin' }).value).toEqual({ date_from: '2026-10-01' });
  });

  it.each([
    [{ date_from: '01/10/2026' }, ['La date de début doit être une date au format AAAA-MM-JJ.']],
    [{ date_from: '2026-02-30' }, ['La date de début doit être une date au format AAAA-MM-JJ.']],
    [{ date_to: 'demain' }, ['La date de fin doit être une date au format AAAA-MM-JJ.']],
    [{ date_to: '2026-13-01' }, ['La date de fin doit être une date au format AAAA-MM-JJ.']],
    [{ date_from: '2026-10-10', date_to: '2026-10-01' }, ['La date de début ne peut pas être postérieure à la date de fin.']],
    [{ date_from: '2025-01-01', date_to: '2026-10-19' }, ['La période ne peut pas dépasser 366 jours.']],
  ])('rejects %j in French', (query, expected) => {
    expect(messages(run(query))).toEqual(expected);
  });

  it('accepts exactly 366 days', () => {
    expect(run({ date_from: '2025-10-19', date_to: '2026-10-19' }).error).toBeUndefined();
  });
});
