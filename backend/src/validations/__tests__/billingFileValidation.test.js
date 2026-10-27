const schemas = require('../billingFileValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate : un champ inconnu est retiré, jamais transmis.
const check = (schema, value) => schemas[schema].validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => (result.error ? result.error.details.map((d) => d.message) : []);

describe('billingFileValidation.create', () => {
  it('requires the client, in French', () => {
    expect(messages(check('create', {}))).toContain('Le client du dossier est requis.');
  });

  it('accepts a file from a booking with its containers and trims the texts', () => {
    const { error, value } = check('create', {
      client_id: 3,
      booking_id: 9,
      container_ids: [4, 5],
      bl_number: '  MEDU123  ',
      legacy_ref: ' deb2500558 ',
      taxable_value: '1500000',
    });
    expect(error).toBeUndefined();
    expect(value).toMatchObject({ bl_number: 'MEDU123', legacy_ref: 'DEB2500558', container_ids: [4, 5], taxable_value: 1500000 });
  });

  it('turns empty optional texts into null and defaults to no container', () => {
    const { value } = check('create', { client_id: 3, vessel: '', booking_id: null });
    expect(value).toMatchObject({ vessel: null, booking_id: null, container_ids: [] });
  });

  it('refuses a container twice, a negative taxable value and too long texts', () => {
    const result = messages(check('create', { client_id: 3, container_ids: [4, 4], taxable_value: -1, vessel: 'x'.repeat(101) }));
    expect(result).toEqual(
      expect.arrayContaining([
        'Un conteneur ne peut figurer qu’une fois dans le dossier.',
        'La valeur imposable doit être un montant entier positif en FCFA.',
        'Le navire ne doit pas dépasser 100 caractères.',
      ])
    );
  });

  it('never takes a number, a status or a date of opening from the client', () => {
    const { error, value } = check('create', { client_id: 3, number: 'DEB2600001', status: 'facture', opened_on: '2026-01-01' });
    expect(error).toBeUndefined();
    expect(value).not.toHaveProperty('number');
    expect(value).not.toHaveProperty('status');
    expect(value).not.toHaveProperty('opened_on');
  });
});

describe('billingFileValidation.update', () => {
  it('requires at least one change', () => {
    expect(messages(check('update', {}))).toEqual(['Aucune modification fournie.']);
  });

  it('accepts a partial change, including clearing the booking', () => {
    expect(check('update', { booking_id: null, container_ids: [] }).error).toBeUndefined();
  });
});

describe('billingFileValidation.cancel', () => {
  it('requires a reason of at least 5 characters', () => {
    expect(messages(check('cancel', {}))).toEqual(['Le motif d’annulation est requis.']);
    expect(messages(check('cancel', { reason: ' abc ' }))).toEqual(['Le motif d’annulation doit contenir au moins 5 caractères.']);
  });
});

describe('billingFileValidation.list', () => {
  it('defaults to 10 lines per page and accepts the status and client filters', () => {
    const { error, value } = check('list', { status: 'ouvert', client_id: '4' });
    expect(error).toBeUndefined();
    expect(value).toMatchObject({ page: 1, limit: 10, status: 'ouvert', client_id: 4 });
  });

  it('refuses an unknown status', () => {
    expect(messages(check('list', { status: 'payé' }))).toEqual(['Le statut doit être : ouvert, facture, annule.']);
  });
});

describe('billingFileValidation.lineCreate / lineUpdate', () => {
  it('requires the catalogue label', () => {
    expect(messages(check('lineCreate', {}))).toEqual(['Le libellé du catalogue est requis.']);
  });

  it('never takes a nature, a label or an account typed by the client', () => {
    const { value } = check('lineCreate', { item_id: 1, nature: 'prestation', label: 'X', account_number: '706' });
    expect(value).toEqual({ item_id: 1 });
  });

  it('accepts whole amounts in FCFA, as numbers or texts, and clears empty receipt fields', () => {
    const { error, value } = check('lineCreate', {
      item_id: 1,
      third_party_id: 7,
      actual_amount: '9880593',
      receipt_type: 'quittance_tresor',
      receipt_ref: ' QT-1 ',
      receipt_date: '2026-10-20',
      paid_from: 'banque',
    });
    expect(error).toBeUndefined();
    expect(value).toMatchObject({ actual_amount: 9880593, receipt_ref: 'QT-1' });
    expect(check('lineCreate', { item_id: 1, receipt_ref: '', receipt_type: null }).value).toMatchObject({ receipt_ref: null });
  });

  it('refuses decimals, a receipt dated in the future and an unknown payment mode', () => {
    const result = messages(check('lineCreate', { item_id: 1, actual_amount: 10.5, receipt_date: '2999-01-01', paid_from: 'mobile' }));
    expect(result).toEqual(
      expect.arrayContaining([
        'Le montant réel doit être un montant entier positif en FCFA.',
        'La date de la pièce ne peut pas être dans le futur.',
        'Le mode de paiement doit être : caisse, banque.',
      ])
    );
  });

  it('never moves a line to another label: item_id is refused on a change', () => {
    expect(messages(check('lineUpdate', { item_id: 2 }))).toEqual([
      'Le libellé d’une ligne ne change pas : supprimez-la et saisissez-en une autre.',
    ]);
    expect(messages(check('lineUpdate', {}))).toEqual(['Aucune modification fournie.']);
  });
});

describe('billingFileValidation.lineParams', () => {
  it('requires both identifiers', () => {
    expect(check('lineParams', { id: '3', lineId: '8' }).error).toBeUndefined();
    expect(messages(check('lineParams', { id: '3' }))).toEqual(["L'identifiant de la ligne est requis."]);
  });
});
