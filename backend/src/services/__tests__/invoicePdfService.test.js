const path = require('path');
const { execFile } = require('child_process');
const { renderInvoice, buildParties, buildTotals, formatAmount, formatDay, verificationUrl, pdfFileName } = require('../invoicePdfService');
const { INVOICE_LABELS } = require('../../locales/invoiceDocuments');

// Chaque test rend un PDF puis le relit dans un processus à part : plus de 5 s quand toutes les suites
// tournent ensemble (faux échecs), sans rapport avec la justesse du rendu.
jest.setTimeout(30_000);

const line = (position, extra) => ({ id: position, position, quantity: 1, unit_price: null, third_party_name: null, receipt_type: null, receipt_ref: null, receipt_date: null, ...extra });

const INVOICE = {
  id: 30,
  number: 'FAC2600001',
  verification_code: 'ABCDEFGH2345',
  kind: 'principale',
  status: 'emise',
  is_specimen: false,
  issued_on: '2026-11-10',
  prestations_ht: 50000,
  vat_amount: 9625,
  prestations_ttc: 59625,
  debours: 9880593,
  cautions: 0,
  gross_total: 9940218,
  provisions: 0,
  net_to_pay: 9940218,
  cancelled_at: null,
  cancel_reason: null,
  snapshot: {
    issuer: {
      company_name: 'SOBRO SARL',
      legal_form: 'SARL',
      niu: 'M012345678901A',
      rccm: 'RC/DLA/2019/B/0042',
      address: 'Rue Joss, Akwa',
      city: 'Douala',
      phone: '+237699000111',
      email: 'facturation@sobro.cm',
      bank_name: 'Afriland First Bank',
      bank_account: 'CM21 10005 00001 01234567890 12',
      invoice_footer: 'Débours refacturés à l’identique sur justificatifs, hors champ de la TVA.',
      is_example: false,
    },
    issued_by_name: 'Awa Manager',
    client: { code: 'CLI0007', name: 'KREW', type: 'imp_exp', niu: 'M012345678901B', rccm: 'RC/DLA/2020/B/1', city: 'Douala', street: 'Bonapriso' },
    file: { number: 'DEB2600003', legacy_ref: 'DEB2500558', bl_number: 'MEDU1234567', vessel: 'MSC ANNA' },
    booking: { number: 'ZU1400003', shipping_company: 'MSC' },
    containers: ['MSCU1234565', 'MSCU7654321'],
    vat: { base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 },
  },
  lines: [
    line(1, { label: 'Liquidation', nature: 'prestation', quantity: 2, unit_price: 25000, amount: 50000 }),
    line(2, { label: 'Droits de douane', nature: 'debours', amount: 9880593, third_party_name: 'Trésor public', receipt_type: 'quittance_tresor', receipt_ref: 'QT-118', receipt_date: '2026-11-08' }),
  ],
};

const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\n/g) ?? []).length;
const CLI = path.join(__dirname, '../../../test/pdfTextCli.js');
const text = (buffer) =>
  new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [CLI], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr || err.message)) : resolve(JSON.parse(stdout).join('\n'))
    );
    child.stdin.end(buffer);
  });

describe('formatting', () => {
  it('writes amounts with plain spaces and days without time zone', () => {
    expect(formatAmount(9940218)).toBe('9 940 218');
    expect(formatAmount(-1500)).toBe('-1 500');
    expect(formatDay('2026-11-10', 'fr')).toBe('10/11/2026');
    expect(formatDay('2026-11-10', 'en')).toBe('10 Nov 2026');
  });

  it('gives the verification address and the file name', () => {
    expect(verificationUrl(INVOICE)).toMatch(/\/verification\/facture\/FAC2600001\/ABCDEFGH2345$/);
    expect(pdfFileName(INVOICE)).toBe('facture-FAC2600001.pdf');
  });
});

describe('buildParties and buildTotals', () => {
  it('show the frozen client and file, without empty values', () => {
    const { client, file } = buildParties(INVOICE, 'fr');
    expect(client).toEqual([
      ['Code client', 'CLI0007'],
      ['NIU', 'M012345678901B'],
      ['RCCM', 'RC/DLA/2020/B/1'],
      ['', 'Bonapriso, Douala'],
    ]);
    expect(file).toContainEqual(['Conteneurs', 'MSCU1234565, MSCU7654321']);
    expect(file).toContainEqual(['Ancien n°', 'DEB2500558']);
  });

  it('follow the formula, with the VAT rate kept by the invoice', () => {
    expect(buildTotals(INVOICE, 'fr')).toEqual([
      ['Prestations HT', 50000],
      ['TVA 19,25 %', 9625],
      ['Prestations TTC', 59625],
      ['Débours', 9880593],
      ['Total de la facture', 9940218, 'strong'],
      ['Net à payer', 9940218, 'final'],
    ]);
  });

  it('show no VAT on a complement, and a refund when the provisions exceed the total', () => {
    const complement = { ...INVOICE, kind: 'complement_debours', prestations_ht: 0, vat_amount: 0, prestations_ttc: 0, debours: 1000, cautions: 500, gross_total: 1500, provisions: 2000, net_to_pay: -500 };
    expect(buildTotals(complement, 'fr')).toEqual([
      ['Débours', 1000],
      ['Cautions', 500],
      ['Total de la facture', 1500, 'strong'],
      ['Provisions reçues', -2000],
      ['À rembourser au client', 500, 'final'],
    ]);
  });
});

describe('labels', () => {
  const flatten = (object, prefix = '') =>
    Object.entries(object).flatMap(([key, value]) => (typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`]));

  it('have the same keys in French and in English', () => {
    expect(flatten(INVOICE_LABELS.en).sort()).toEqual(flatten(INVOICE_LABELS.fr).sort());
  });
});

describe('renderInvoice', () => {
  it('prints the issuer, the number, the client, the lines, the totals and the verification address', async () => {
    const buffer = await renderInvoice(INVOICE, { language: 'fr' });
    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(buffer)).toBe(1);
    const content = await text(buffer);
    ['SOBRO SARL', 'FACTURE', 'FAC2600001', 'KREW', 'Liquidation', 'Droits de douane', 'QT-118', 'Trésor public', '9 940 218 FCFA', 'Net à payer', 'TVA 19,25 %', 'Afriland First Bank', 'Page 1 sur 1'].forEach(
      (expected) => expect(content).toContain(expected)
    );
    expect(content).toContain('/verification/facture/FAC2600001/ABCDEFGH2345');
    expect(content).not.toContain('SPÉCIMEN');
    expect(content).not.toContain('ANNULÉE');
  });

  it('marks a specimen on every page as without value', async () => {
    const content = await text(await renderInvoice({ ...INVOICE, number: 'SPC2600001', is_specimen: true }));
    expect(content).toContain('SPÉCIMEN — sans valeur');
  });

  it('marks a cancelled invoice: watermark, notice and reason', async () => {
    const content = await text(await renderInvoice({ ...INVOICE, status: 'annulee', cancelled_at: '2026-11-12T09:30:00Z', cancel_reason: 'Erreur de client' }));
    expect(content).toContain('ANNULÉE');
    expect(content).toContain('Erreur de client');
  });

  it('warns when the identity of the issuer was still an example', async () => {
    const invoice = { ...INVOICE, snapshot: { ...INVOICE.snapshot, issuer: { ...INVOICE.snapshot.issuer, is_example: true } } };
    expect(await text(await renderInvoice(invoice))).toContain('valeurs d');
  });

  it('runs over several pages for a long file, numbering every page', async () => {
    const lines = Array.from({ length: 60 }, (_, index) => line(index + 1, { label: `Débours ${index + 1}`, nature: 'debours', amount: 1000, third_party_name: 'Port Autonome de Douala', receipt_type: 'recu_port', receipt_ref: `R-${index + 1}` }));
    const buffer = await renderInvoice({ ...INVOICE, lines });
    const pages = pageCount(buffer);
    expect(pages).toBeGreaterThan(1);
    const content = await text(buffer);
    expect(content).toContain(`Page ${pages} sur ${pages}`);
    expect(content).toContain('Débours 60');
  });

  it('is written in English on request', async () => {
    const content = await text(await renderInvoice(INVOICE, { language: 'en' }));
    expect(content).toContain('INVOICE');
    expect(content).toContain('Net amount due');
    expect(content).toContain('9 940 218 XAF');
  });
});
