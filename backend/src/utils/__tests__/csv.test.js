const { toCsv, csvCell } = require('../csv');

describe('csvCell', () => {
  it.each([
    [null, ''],
    [undefined, ''],
    ['Total', 'Total'],
    [120.5, '120,5'],
    [99600, '99600'],
    [0, '0'],
    ['Total; Bonabéri', '"Total; Bonabéri"'],
    ['Station "Nord"', '"Station ""Nord"""'],
    ['ligne 1\nligne 2', '"ligne 1\nligne 2"'],
  ])('formats %j as %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  // Injection de formule : une cellule commençant par = + - @ (ou tabulation, retour chariot)
  // serait exécutée par Excel ; elle est neutralisée par une apostrophe.
  it.each(['=HYPERLINK("http://x")', '+33', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd'])('neutralizes the formula %j', (value) => {
    expect(csvCell(value).replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('keeps negative numbers as numbers (not text)', () => {
    expect(csvCell(-3.5)).toBe('-3,5');
  });
});

describe('toCsv', () => {
  it('writes a BOM, a header and CRLF-separated rows (Excel in French)', () => {
    const csv = toCsv(
      [
        { label: 'Date', value: (row) => row.date },
        { label: 'Litres', value: (row) => row.liters },
      ],
      [
        { date: '12/10/2026', liters: 120.5 },
        { date: '13/10/2026', liters: null },
      ]
    );

    expect(csv).toBe('\uFEFFDate;Litres\r\n12/10/2026;120,5\r\n13/10/2026;\r\n');
  });

  it('writes only the header when there is no row', () => {
    expect(toCsv([{ label: 'Date', value: () => '' }], [])).toBe('\uFEFFDate\r\n');
  });
});
