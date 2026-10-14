const { pageOf, pagination, escapeLike, fullName } = require('../pagination');

describe('pageOf', () => {
  it('defaults to page 1 with 10 rows', () => {
    expect(pageOf({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(pageOf()).toEqual({ page: 1, limit: 10, offset: 0 });
  });

  it('computes the offset and caps the page size at 100', () => {
    expect(pageOf({ page: '3', limit: '20' })).toEqual({ page: 3, limit: 20, offset: 40 });
    expect(pageOf({ page: 2, limit: 1000 })).toEqual({ page: 2, limit: 100, offset: 100 });
  });

  it('ignores invalid values', () => {
    expect(pageOf({ page: 'abc', limit: -5 })).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(pageOf({ page: 2.9, limit: 5.5 })).toEqual({ page: 2, limit: 5, offset: 5 });
  });
});

describe('pagination', () => {
  it('counts pages, none when empty', () => {
    expect(pagination(1, 10, '25')).toEqual({ page: 1, limit: 10, total: 25, totalPages: 3 });
    expect(pagination(1, 10, 0)).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });
});

describe('escapeLike', () => {
  it('neutralises LIKE wildcards', () => {
    expect(escapeLike('100%_ok\\')).toBe('100\\%\\_ok\\\\');
  });
});

describe('fullName', () => {
  it('joins the names present', () => {
    expect(fullName('Jean', 'Mbarga')).toBe('Jean Mbarga');
    expect(fullName(null, 'Mbarga')).toBe('Mbarga');
    expect(fullName(null, null)).toBeNull();
  });
});
