const { next, formatDocumentNumber } = require('../counterService');

function fakeTrx(lastValue) {
  const raw = jest.fn(async () => ({ rows: [{ last_value: String(lastValue) }] }));
  return { raw };
}

describe('formatDocumentNumber', () => {
  it('writes the kind, the two-digit year and five digits', () => {
    expect(formatDocumentNumber('DEB', 2027, 1)).toBe('DEB2700001');
    expect(formatDocumentNumber('FAC', 2026, 12345)).toBe('FAC2612345');
  });
});

describe('next', () => {
  it('increments the counter of the kind and year of the Douala date, inside the given transaction', async () => {
    const trx = fakeTrx(1);
    await expect(next(trx, 'FAC', '2027-01-01')).resolves.toBe('FAC2700001');
    const [sql, bindings] = trx.raw.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO document_counters \(kind, year, last_value\) VALUES \(\?, \?, 1\)/);
    expect(sql).toMatch(/ON CONFLICT \(kind, year\) DO UPDATE SET last_value = document_counters\.last_value \+ 1/);
    expect(sql).toMatch(/RETURNING last_value/);
    expect(bindings).toEqual(['FAC', 2027]);
  });

  it('uses the year of the date given, so test numbers of 2026 never touch 2027', async () => {
    const trx = fakeTrx(42);
    await expect(next(trx, 'DEB', '2026-12-31')).resolves.toBe('DEB2600042');
    expect(trx.raw.mock.calls[0][1]).toEqual(['DEB', 2026]);
  });

  it('refuses an unknown kind or an invalid date without touching the database', async () => {
    const trx = fakeTrx(1);
    await expect(next(trx, 'BS', '2027-01-01')).rejects.toThrow('Type de numéro inconnu.');
    await expect(next(trx, 'FAC', '2027-02-30')).rejects.toThrow('Date de numérotation invalide.');
    expect(trx.raw).not.toHaveBeenCalled();
  });

  it('requires a transaction: a number must be consumed with the document that uses it', async () => {
    await expect(next(undefined, 'FAC', '2027-01-01')).rejects.toThrow('transaction');
  });
});
