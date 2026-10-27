const thirdParty = require('../thirdPartyValidation');
const billingItem = require('../billingItemValidation');
const setting = require('../settingValidation');

const check = (schema, value) => schema.validate(value, { abortEarly: false, convert: true });
const messages = (result) => (result.error ? result.error.details.map((d) => d.message) : []);

describe('thirdPartyValidation', () => {
  it('accepts a third party with a known kind; the code is optional (generated)', () => {
    const { error, value } = check(thirdParty.create, { name: 'Port Autonome de Douala', kind: 'port' });
    expect(error).toBeUndefined();
    expect(value.name).toBe('Port Autonome de Douala');
  });

  it('requires the name and the kind, in French', () => {
    expect(messages(check(thirdParty.create, {}))).toEqual([
      'Le nom du tiers est requis.',
      'La catégorie du tiers est requise.',
    ]);
  });

  it('refuses an unknown kind with the list of allowed ones', () => {
    expect(messages(check(thirdParty.create, { name: 'X Y', kind: 'fournisseur' }))[0]).toMatch(/catégorie du tiers/);
  });

  it('normalises the NIU (uppercase, no spaces) and checks its 14 characters', () => {
    expect(check(thirdParty.create, { name: 'PAD', kind: 'port', niu: ' m0123 4567 8901a ' }).value.niu).toBe('M012345678901A');
    expect(messages(check(thirdParty.create, { name: 'PAD', kind: 'port', niu: 'M01' }))).toEqual([
      'Le NIU doit contenir 14 caractères (lettres et chiffres).',
    ]);
  });

  it('normalises the code to uppercase and checks its format', () => {
    expect(check(thirdParty.create, { name: 'PAD', kind: 'port', code: 'pad' }).value.code).toBe('PAD');
    expect(messages(check(thirdParty.create, { name: 'PAD', kind: 'port', code: 'P A' }))[0]).toMatch(/code du tiers/);
  });

  it('refuses an empty update', () => {
    expect(messages(check(thirdParty.update, {}))).toEqual(['Aucune modification fournie.']);
  });

  it('cleans the list filters and caps the page size at 100', () => {
    const { value } = check(thirdParty.list, { search: ' kribi ', kind: 'port', active: 'true' });
    expect(value).toEqual({ search: 'kribi', kind: 'port', active: true, page: 1, limit: 10 });
    expect(messages(check(thirdParty.list, { limit: 101 })).length).toBe(1);
  });
});

describe('billingItemValidation', () => {
  const debours = {
    code: 'redevance_pak',
    label: 'Redevance PAK',
    nature: 'debours',
    account_number: '4711',
    allowed_receipt_types: ['recu_port'],
  };

  it('accepts a débours with its receipt types and uppercases the code', () => {
    const { error, value } = check(billingItem.create, debours);
    expect(error).toBeUndefined();
    expect(value.code).toBe('REDEVANCE_PAK');
  });

  it('requires code, label, nature and account', () => {
    expect(messages(check(billingItem.create, {}))).toEqual([
      'Le code du libellé est requis.',
      'Le libellé est requis.',
      'La nature est requise.',
      'Le compte est requis.',
    ]);
  });

  it('refuses an unknown receipt type or a duplicate', () => {
    expect(messages(check(billingItem.create, { ...debours, allowed_receipt_types: ['photo'] }))[0]).toMatch(
      /type de pièce/
    );
    expect(
      messages(check(billingItem.create, { ...debours, allowed_receipt_types: ['recu_port', 'recu_port'] }))[0]
    ).toMatch(/une seule fois/);
  });

  it('accepts a whole default price in francs, or none', () => {
    expect(check(billingItem.create, { ...debours, default_price: 50000 }).error).toBeUndefined();
    expect(check(billingItem.create, { ...debours, default_price: null }).error).toBeUndefined();
    expect(messages(check(billingItem.create, { ...debours, default_price: 12.5 }))[0]).toMatch(/prix par défaut/);
  });
});

describe('settingValidation', () => {
  it('validates the body: a value object and an effective date', () => {
    expect(check(setting.body, { value: { date: '2027-01-01' }, effective_from: '2026-11-02' }).error).toBeUndefined();
    expect(messages(check(setting.body, { value: 'x', effective_from: '2026-02-30' }))).toEqual([
      'La valeur du paramètre est invalide.',
      "La date d'effet doit être une date au format AAAA-MM-JJ.",
    ]);
  });

  it('refuses an unknown setting key', () => {
    expect(messages(check(setting.keyParam, { key: 'taux' }))).toEqual(['Paramètre inconnu.']);
  });

  it('bounds the VAT: base rate in basis points, additional cents in percent', () => {
    expect(setting.VALUE_SCHEMAS.vat.validate({ base_rate_bp: 1750, additional_pct: 10 }).error).toBeUndefined();
    expect(setting.VALUE_SCHEMAS.vat.validate({ base_rate_bp: 10001, additional_pct: 10 }).error).toBeDefined();
    expect(setting.VALUE_SCHEMAS.vat.validate({ base_rate_bp: 17.5, additional_pct: 10 }).error).toBeDefined();
  });

  it('bounds the alert thresholds between 1 and 365 days', () => {
    const ok = { unpaid_days: 30, missing_receipt_days: 7, caution_days: 60 };
    expect(setting.VALUE_SCHEMAS.alert_thresholds.validate(ok).error).toBeUndefined();
    expect(setting.VALUE_SCHEMAS.alert_thresholds.validate({ ...ok, unpaid_days: 0 }).error).toBeDefined();
  });

  it('requires the mandatory legal mentions and never accepts the example flag from the client', () => {
    const identity = {
      company_name: 'SOBRO SARL',
      niu: 'M012345678901A',
      rccm: 'RC/DLA/2015/B/1234',
      address: 'Akwa, Douala',
      city: 'Douala',
    };
    expect(setting.VALUE_SCHEMAS.legal_identity.validate(identity).error).toBeUndefined();
    expect(setting.VALUE_SCHEMAS.legal_identity.validate({ ...identity, is_example: true }).error).toBeDefined();
    expect(setting.VALUE_SCHEMAS.legal_identity.validate({ ...identity, niu: '' }).error).toBeDefined();
  });

  it('checks the billing start date is a real calendar day', () => {
    expect(setting.VALUE_SCHEMAS.billing_start_date.validate({ date: '2027-01-01' }).error).toBeUndefined();
    expect(setting.VALUE_SCHEMAS.billing_start_date.validate({ date: '2027-02-30' }).error).toBeDefined();
  });
});
