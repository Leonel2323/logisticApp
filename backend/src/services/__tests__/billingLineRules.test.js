// Règles d'une ligne de dossier, vérifiées avant l'écriture (la base les impose aussi).
const { buildLine } = require('../billingLineRules');

const SERVICE_ITEM = { id: 1, label: 'Liquidation', nature: 'prestation', allowed_receipt_types: [], default_price: '50000', active: true };
const CUSTOMS_ITEM = {
  id: 2,
  label: 'Droits de douane',
  nature: 'debours',
  allowed_receipt_types: ['quittance_tresor'],
  default_price: null,
  active: true,
};
const DEPOSIT_ITEM = { id: 3, label: 'Caution conteneur', nature: 'caution', allowed_receipt_types: ['recu_armateur'], default_price: null, active: true };
const TRESOR = { id: 7, name: 'Trésor public', active: true };
const MAERSK = { id: 8, name: 'Maersk Cameroun', active: true };

const reject = (fn, status, message) => {
  let error;
  try {
    fn();
  } catch (err) {
    error = err;
  }
  expect(error).toBeDefined();
  expect(error.status).toBe(status);
  if (message) expect(error.message).toBe(message);
};

describe('buildLine — service (prestation)', () => {
  it('copies the label and nature of the catalogue and computes quantity × unit price', () => {
    expect(buildLine({ item: SERVICE_ITEM, input: { quantity: 3, unit_price: 25000, estimated_amount: 70000 } })).toEqual({
      item_id: 1,
      label: 'Liquidation',
      nature: 'prestation',
      quantity: 3,
      unit_price: 25000,
      estimated_amount: 70000,
      actual_amount: 75000,
      third_party_id: null,
      receipt_type: null,
      receipt_ref: null,
      receipt_date: null,
      paid_from: null,
      recovered_at: null,
    });
  });

  it('takes the catalogue price when none is given', () => {
    expect(buildLine({ item: SERVICE_ITEM, input: {} })).toMatchObject({ quantity: 1, unit_price: 50000, actual_amount: 50000 });
  });

  it('requires a unit price when the catalogue has none', () => {
    reject(() => buildLine({ item: { ...SERVICE_ITEM, default_price: null }, input: {} }), 400, 'Le prix unitaire de la prestation est requis.');
  });

  it('refuses a third party, a receipt, a payment mode or a typed amount on a service', () => {
    const message = 'Une prestation n’a ni tiers, ni pièce, ni mode de paiement : c’est FORTRANS qui la facture.';
    reject(() => buildLine({ item: SERVICE_ITEM, input: { third_party_id: 7 }, thirdParty: TRESOR }), 400, message);
    reject(() => buildLine({ item: SERVICE_ITEM, input: { receipt_type: 'facture_tiers', receipt_ref: 'F1' } }), 400, message);
    reject(() => buildLine({ item: SERVICE_ITEM, input: { paid_from: 'caisse' } }), 400, message);
    reject(
      () => buildLine({ item: SERVICE_ITEM, input: { actual_amount: 10 } }),
      400,
      'Le montant d’une prestation est calculé : quantité × prix unitaire.'
    );
  });

  it('refuses a total above 1 000 billion FCFA', () => {
    reject(() => buildLine({ item: SERVICE_ITEM, input: { quantity: 9999, unit_price: 1_000_000_000_000 } }), 400);
  });

  it('refuses an inactive label for a new line', () => {
    reject(
      () => buildLine({ item: { ...SERVICE_ITEM, active: false }, input: { unit_price: 1 } }),
      400,
      'Le libellé « Liquidation » est désactivé : choisissez-en un autre.'
    );
  });
});

describe('buildLine — disbursement and deposit', () => {
  it('records the real amount, the third party and its receipt, quantity 1, no unit price', () => {
    const line = buildLine({
      item: CUSTOMS_ITEM,
      thirdParty: TRESOR,
      input: {
        third_party_id: 7,
        estimated_amount: 9_000_000,
        actual_amount: 9_880_593,
        receipt_type: 'quittance_tresor',
        receipt_ref: ' QT-2025-118 ',
        receipt_date: '2026-10-20',
        paid_from: 'banque',
      },
    });
    expect(line).toEqual({
      item_id: 2,
      label: 'Droits de douane',
      nature: 'debours',
      quantity: 1,
      unit_price: null,
      estimated_amount: 9_000_000,
      actual_amount: 9_880_593,
      third_party_id: 7,
      receipt_type: 'quittance_tresor',
      receipt_ref: 'QT-2025-118',
      receipt_date: '2026-10-20',
      paid_from: 'banque',
      recovered_at: null,
    });
  });

  it('accepts a planned disbursement: third party and estimate only, justified later', () => {
    expect(buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, estimated_amount: 100 } })).toMatchObject({
      actual_amount: null,
      receipt_type: null,
    });
  });

  it('requires the third party that was paid', () => {
    reject(() => buildLine({ item: CUSTOMS_ITEM, input: { actual_amount: 1 } }), 400, 'Un débours ou une caution exige le tiers payé.');
  });

  it('refuses an inactive third party for a new choice', () => {
    reject(
      () => buildLine({ item: CUSTOMS_ITEM, thirdParty: { ...TRESOR, active: false }, input: { third_party_id: 7 } }),
      400,
      'Le tiers « Trésor public » est désactivé : choisissez-en un autre.'
    );
  });

  it('only accepts the receipt types listed for the label (nature = real object of the document)', () => {
    reject(
      () =>
        buildLine({
          item: CUSTOMS_ITEM,
          thirdParty: TRESOR,
          input: { third_party_id: 7, actual_amount: 10, receipt_type: 'facture_tiers', receipt_ref: 'F-1' },
        }),
      400,
      'Pièce non acceptée pour « Droits de douane » : quittance du Trésor attendue.'
    );
  });

  it('keeps the type and the reference of the receipt together, with the real amount', () => {
    reject(
      () => buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, actual_amount: 10, receipt_ref: 'Q1' } }),
      400,
      'Le type et la référence de la pièce vont ensemble.'
    );
    reject(
      () =>
        buildLine({
          item: CUSTOMS_ITEM,
          thirdParty: TRESOR,
          input: { third_party_id: 7, receipt_type: 'quittance_tresor', receipt_ref: 'Q1' },
        }),
      400,
      'Saisissez le montant réel de la pièce.'
    );
    reject(
      () => buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, actual_amount: 10, receipt_date: '2026-10-01' } }),
      400,
      'La date de la pièce va avec sa référence.'
    );
  });

  it('refuses a quantity or a unit price: one line, one document', () => {
    const message = 'Un débours ou une caution correspond à une seule pièce : ni quantité ni prix unitaire.';
    reject(() => buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, quantity: 2 } }), 400, message);
    reject(() => buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, unit_price: 5 } }), 400, message);
  });

  it('records the recovery of a paid deposit only', () => {
    const base = { third_party_id: 8, actual_amount: 20000, receipt_type: 'recu_armateur', receipt_ref: 'R1' };
    expect(buildLine({ item: DEPOSIT_ITEM, thirdParty: MAERSK, input: { ...base, recovered_at: '2026-10-25' } })).toMatchObject({
      recovered_at: '2026-10-25',
    });
    reject(
      () => buildLine({ item: CUSTOMS_ITEM, thirdParty: TRESOR, input: { third_party_id: 7, actual_amount: 1, recovered_at: '2026-10-25' } }),
      400,
      'Seule une caution payée se récupère.'
    );
    reject(
      () => buildLine({ item: DEPOSIT_ITEM, thirdParty: MAERSK, input: { third_party_id: 8, recovered_at: '2026-10-25' } }),
      400,
      'Seule une caution payée se récupère.'
    );
  });
});

describe('buildLine — change of an existing line', () => {
  const current = {
    item_id: 2,
    label: 'Droits de douane',
    nature: 'debours',
    quantity: 1,
    unit_price: null,
    estimated_amount: '100',
    actual_amount: null,
    third_party_id: 7,
    receipt_type: null,
    receipt_ref: null,
    receipt_date: null,
    paid_from: null,
    recovered_at: null,
  };

  it('merges the changes into the line and checks the result as a whole', () => {
    const line = buildLine({
      item: CUSTOMS_ITEM,
      thirdParty: TRESOR,
      current,
      input: { actual_amount: 120, receipt_type: 'quittance_tresor', receipt_ref: 'Q9' },
    });
    expect(line).toMatchObject({ estimated_amount: 100, actual_amount: 120, receipt_type: 'quittance_tresor', third_party_id: 7 });
    expect(line).not.toHaveProperty('item_id');
  });

  it('keeps a line on a label deactivated since, and a third party deactivated since if unchanged', () => {
    expect(() =>
      buildLine({ item: { ...CUSTOMS_ITEM, active: false }, thirdParty: { ...TRESOR, active: false }, current, input: { estimated_amount: 5 } })
    ).not.toThrow();
  });

  it('removes the receipt together with the real amount when the amount is cleared', () => {
    reject(
      () =>
        buildLine({
          item: CUSTOMS_ITEM,
          thirdParty: TRESOR,
          current: { ...current, actual_amount: '120', receipt_type: 'quittance_tresor', receipt_ref: 'Q9' },
          input: { actual_amount: null },
        }),
      400,
      'Saisissez le montant réel de la pièce.'
    );
  });
});
