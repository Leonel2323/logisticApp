const { textKey } = require('../textKey');

describe('textKey', () => {
  it('ignores case, accents, punctuation and extra spaces', () => {
    expect(textKey('  Port  Autonome de DOUALA ')).toBe('port autonome de douala');
    expect(textKey('Trésor public')).toBe(textKey('TRESOR PUBLIC'));
    expect(textKey('CMA-CGM  Cameroun')).toBe(textKey('cma cgm cameroun'));
    expect(textKey('Frais de banque (paiement des droits du client)')).toBe(
      'frais de banque paiement des droits du client'
    );
  });

  it('keeps digits, so two numbered labels stay distinct', () => {
    expect(textKey('Vacation DGD9')).not.toBe(textKey('Vacation DGD'));
  });

  it('returns an empty key for text without letters or digits', () => {
    expect(textKey(' -- ')).toBe('');
    expect(textKey(null)).toBe('');
  });
});
