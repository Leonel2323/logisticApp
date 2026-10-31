const { tally, facetCounts } = require('../facetCounts');

describe('tally', () => {
  it('counts each known value and the total, zero for a missing value', () => {
    expect(tally([{ value: 'ouvert', count: '3' }, { value: 'facture', count: '2' }], ['ouvert', 'facture', 'annule'])).toEqual({
      total: 5,
      ouvert: 3,
      facture: 2,
      annule: 0,
    });
  });

  it('keeps an unknown value in the total only', () => {
    expect(tally([{ value: 'emise', count: 1 }, { value: 'autre', count: 4 }], ['emise', 'annulee'])).toEqual({ total: 5, emise: 1, annulee: 0 });
  });

  it('gives zeros for an empty list', () => {
    expect(tally([], ['prestation', 'debours', 'caution'])).toEqual({ total: 0, prestation: 0, debours: 0, caution: 0 });
  });
});

describe('facetCounts', () => {
  it('groups the filtered query by the counted column', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      count: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockResolvedValue([{ value: 'emise', count: '7' }]),
    };
    await expect(facetCounts(query, 'i.status', ['emise', 'annulee'])).resolves.toEqual({ total: 7, emise: 7, annulee: 0 });
    expect(query.select).toHaveBeenCalledWith('i.status as value');
    expect(query.count).toHaveBeenCalledWith({ count: '*' });
    expect(query.groupBy).toHaveBeenCalledWith('i.status');
  });
});
