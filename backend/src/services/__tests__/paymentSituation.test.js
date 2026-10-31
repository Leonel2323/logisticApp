const { paymentSituation } = require('../billingMath');

const base = { fileStatus: 'facture', invoiced: 1_000_000, provisions: 0, settlements: 0, refunds: 0 };

describe('paymentSituation — situation de paiement calculée', () => {
  it('is "à régler" for an invoiced file with nothing received', () => {
    expect(paymentSituation(base)).toMatchObject({ status: 'a_regler', balance: 1_000_000, paid: 0, to_refund: 0 });
  });

  it('is "partiellement réglé" once something is received, provisions and settlements alike', () => {
    expect(paymentSituation({ ...base, provisions: 300_000 })).toMatchObject({ status: 'partiel', balance: 700_000, paid: 300_000 });
    expect(paymentSituation({ ...base, provisions: 300_000, settlements: 200_000 })).toMatchObject({ status: 'partiel', balance: 500_000 });
  });

  it('is "soldé" when what was received equals what was invoiced', () => {
    expect(paymentSituation({ ...base, provisions: 400_000, settlements: 600_000 })).toMatchObject({ status: 'solde', balance: 0, to_refund: 0 });
  });

  it('is "à rembourser" when the client paid more than the invoices, with the amount to give back', () => {
    expect(paymentSituation({ ...base, provisions: 1_200_000 })).toMatchObject({ status: 'a_rembourser', balance: -200_000, to_refund: 200_000 });
  });

  it('counts a refund as money given back: the file is settled again once the excess is returned', () => {
    expect(paymentSituation({ ...base, provisions: 1_200_000, refunds: 200_000 })).toMatchObject({ status: 'solde', balance: 0, paid: 1_000_000 });
  });

  it('has no situation yet for an open file (provisions are only shown), and none when nothing is invoiced nor received', () => {
    expect(paymentSituation({ ...base, fileStatus: 'ouvert', invoiced: 0, provisions: 250_000 })).toMatchObject({ status: null, paid: 250_000 });
    expect(paymentSituation({ ...base, fileStatus: 'annule', invoiced: 0 })).toMatchObject({ status: null });
  });

  it('asks to give back everything received on a cancelled file', () => {
    expect(paymentSituation({ ...base, fileStatus: 'annule', invoiced: 0, provisions: 250_000 })).toMatchObject({
      status: 'a_rembourser',
      to_refund: 250_000,
    });
  });

  it('turns amounts given as text (bigint) into safe numbers, and refuses an unsafe one', () => {
    expect(paymentSituation({ ...base, invoiced: '1000000', provisions: '100000' })).toMatchObject({ balance: 900_000 });
    expect(() => paymentSituation({ ...base, invoiced: '9007199254740993' })).toThrow(/Montant invalide/);
  });

  it('always balances: balance = invoiced − (provisions + settlements − refunds) (property)', () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 300; i += 1) {
      const input = {
        fileStatus: 'facture',
        invoiced: Math.floor(random() * 20_000_000),
        provisions: Math.floor(random() * 10_000_000),
        settlements: Math.floor(random() * 10_000_000),
        refunds: 0,
      };
      input.refunds = Math.floor(random() * (input.provisions + input.settlements + 1));
      const result = paymentSituation(input);
      expect(result.paid).toBe(input.provisions + input.settlements - input.refunds);
      expect(result.balance).toBe(input.invoiced - result.paid);
      expect(result.to_refund).toBe(Math.max(0, -result.balance));
    }
  });
});
