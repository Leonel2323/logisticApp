const validation = require('../containerMovementValidation');
const { joiPrefs } = require('../joiMessages');

const OPTIONS = { ...joiPrefs, abortEarly: false, stripUnknown: true };

describe('containerMovementValidation', () => {
  it('only describes the list filters: movements are never written through this API', () => {
    expect(Object.keys(validation)).toEqual(['list']);
  });

  it('shows 10 rows by default, 100 at most', () => {
    expect(validation.list.validate({}, OPTIONS).value).toEqual({ page: 1, limit: 10 });
    expect(validation.list.validate({ limit: 101 }, OPTIONS).error).toBeDefined();
  });

  it('converts the filters from the query string', () => {
    const { error, value } = validation.list.validate(
      { container_id: '5', movement_type: 'OUT', is_cancelled: 'true' },
      OPTIONS
    );

    expect(error).toBeUndefined();
    expect(value).toMatchObject({ container_id: 5, movement_type: 'OUT', is_cancelled: true });
  });

  it('refuses an unknown movement type', () => {
    expect(validation.list.validate({ movement_type: 'TRANSIT' }, OPTIONS).error).toBeDefined();
  });
});
