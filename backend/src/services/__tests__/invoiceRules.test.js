// Préparation d'une facture : règles pures (aucune base).
const { prepareInvoice, clientIdentityProblem } = require('../invoiceRules');

const VAT = { base_rate_bp: 1750, additional_pct: 10 };
const IDENTITY = { company_name: 'SOBRO SARL', is_example: false };
const COMPANY = { id: 7, name: 'KREW', type: 'imp_exp', niu: 'M012345678901A', rccm: 'RC/DLA/2020/B/1234', cni_number: null };

const service = (id, amount, extra = {}) => ({ id, label: `Prestation ${id}`, nature: 'prestation', quantity: 1, unit_price: amount, actual_amount: amount, invoice_id: null, ...extra });
const outlay = (id, amount, extra = {}) => ({
  id,
  label: `Débours ${id}`,
  nature: 'debours',
  quantity: 1,
  unit_price: null,
  actual_amount: amount,
  receipt_type: 'recu_port',
  receipt_ref: `R-${id}`,
  third_party_name: 'Port Autonome de Douala',
  invoice_id: null,
  ...extra,
});

const prepare = (file, options = {}) =>
  prepareInvoice({ file: { status: 'ouvert', client: COMPANY, ...file }, vat: VAT, legalIdentity: IDENTITY, startDate: '2027-01-01', today: '2026-11-10', ...options });

describe('prepareInvoice — kind, series and totals', () => {
  it('invoices every line of an open file as the main invoice, VAT once on the services', () => {
    const result = prepare({ lines: [service(1, 50000), service(2, 30000), outlay(3, 9880593)] });

    expect(result.kind).toBe('principale');
    expect(result.lines.map((line) => line.id)).toEqual([1, 2, 3]);
    expect(result.totals).toEqual({
      prestations_ht: 80000,
      vat_amount: 15400,
      prestations_ttc: 95400,
      debours: 9880593,
      cautions: 0,
      gross_total: 9975993,
      provisions: 0,
      net_to_pay: 9975993,
    });
    expect(result.blockers).toEqual([]);
  });

  it('deducts the provisions received from the net to pay of the main invoice (negative: to refund)', () => {
    const lines = [service(1, 50000), outlay(2, 100000)];
    expect(prepare({ lines }, { provisions: 60000 }).totals).toMatchObject({ gross_total: 159625, provisions: 60000, net_to_pay: 99625 });
    expect(prepare({ lines }, { provisions: 200000 }).totals).toMatchObject({ provisions: 200000, net_to_pay: -40375 });
  });

  it('never deducts them twice: a complement invoice carries no provision', () => {
    const result = prepare({ status: 'facture', lines: [service(1, 50000, { invoice_id: 3 }), outlay(4, 25000)] }, { provisions: 60000 });
    expect(result.totals).toMatchObject({ provisions: 0, net_to_pay: 25000 });
  });

  it('is a specimen in the SPC series before the start date, a real FAC invoice from that day on', () => {
    expect(prepare({ lines: [service(1, 1000)] })).toMatchObject({ is_specimen: true, series: 'SPC' });
    expect(prepare({ lines: [service(1, 1000)] }, { today: '2027-01-01' })).toMatchObject({ is_specimen: false, series: 'FAC' });
  });

  it('invoices only the outlays not yet invoiced of an invoiced file, as a complement without VAT', () => {
    const result = prepare({
      status: 'facture',
      lines: [service(1, 50000, { invoice_id: 3 }), outlay(2, 1000, { invoice_id: 3 }), outlay(4, 25000), outlay(5, 5000, { nature: 'caution' })],
    });

    expect(result.kind).toBe('complement_debours');
    expect(result.lines.map((line) => line.id)).toEqual([4, 5]);
    expect(result.totals).toMatchObject({ prestations_ht: 0, vat_amount: 0, debours: 25000, cautions: 5000, gross_total: 30000 });
  });
});

describe('prepareInvoice — what stops an invoice', () => {
  it('lists the outlays without their receipt or their amount', () => {
    const result = prepare({
      lines: [service(1, 1000), outlay(2, null, { label: 'Droits de douane', receipt_type: null, receipt_ref: null }), outlay(3, 400, { label: 'Caution conteneur', nature: 'caution', receipt_type: null, receipt_ref: null })],
    });

    expect(result.blockers).toEqual([
      {
        code: 'unjustified_lines',
        message: '2 lignes sans pièce justificative : Droits de douane, Caution conteneur. Justifiez-les ou retirez-les du dossier.',
        lines: [
          { id: 2, label: 'Droits de douane' },
          { id: 3, label: 'Caution conteneur' },
        ],
      },
    ]);
  });

  it('refuses an invoice without any line', () => {
    expect(prepare({ lines: [] }).blockers).toEqual([{ code: 'no_lines', message: 'Aucune ligne à facturer.' }]);
    expect(prepare({ status: 'facture', lines: [service(1, 50000, { invoice_id: 3 })] }).blockers).toEqual([
      { code: 'no_lines', message: 'Aucun débours ni caution à facturer en complément : ajoutez-les au dossier d’abord.' },
    ]);
  });

  it('requires the legal identity of the client, according to its category', () => {
    expect(clientIdentityProblem(COMPANY)).toBeNull();
    expect(clientIdentityProblem({ ...COMPANY, type: 'intermediaire', rccm: null })).toBe(
      'Identité légale du client incomplète : NIU et RCCM requis pour un client « Intermédiaire » (fiche du client KREW).'
    );
    expect(clientIdentityProblem({ ...COMPANY, type: 'particulier', niu: null, rccm: null })).toBe(
      'Identité légale du client incomplète : numéro de CNI requis pour un client « Particulier » (fiche du client KREW).'
    );
    expect(clientIdentityProblem({ ...COMPANY, type: 'particulier', niu: null, rccm: null, cni_number: '123456789' })).toBeNull();

    const result = prepare({ client: { ...COMPANY, niu: null }, lines: [service(1, 1000)] });
    expect(result.blockers.map((blocker) => blocker.code)).toEqual(['client_identity']);
  });

  it('warns, without refusing, while the legal identity of FORTRANS is still an example', () => {
    const result = prepare({ lines: [service(1, 1000)] }, { legalIdentity: { ...IDENTITY, is_example: true } });
    expect(result.blockers).toEqual([]);
    expect(result.warnings).toEqual([
      {
        code: 'example_identity',
        message: 'L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : elle figurera telle quelle sur la facture.',
      },
    ]);
  });
});
