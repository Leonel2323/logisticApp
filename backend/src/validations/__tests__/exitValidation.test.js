const v = require('../exitValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate.
const OPTIONS = { ...joiPrefs, abortEarly: false, stripUnknown: true };
const VALID = {
  vehicle_id: 7,
  destination_type: 'client',
  destination_name: 'CAMRAIL Bonabéri',
  reason: 'livraison',
  notes: 'RAS',
  processed: false,
};
const messages = (result) => result.error.details.map((d) => d.message);

describe('exit', () => {
  it('accepts a minimal delivery and normalises the text', () => {
    const { error, value } = v.exit.validate(
      { ...VALID, destination_name: '  CAMRAIL Bonabéri ', destination_address: '   ', seal_number: ' P123 ', notes: '  RAS ' },
      OPTIONS
    );
    expect(error).toBeUndefined();
    expect(value.destination_name).toBe('CAMRAIL Bonabéri');
    expect(value.destination_address).toBeUndefined();
    expect(value.seal_number).toBe('P123');
    expect(value.notes).toBe('RAS');
    expect(value.assign_driver).toBe(false);
  });

  it('requires the observations, three characters at least (« RAS »)', () => {
    expect(messages(v.exit.validate({ ...VALID, notes: undefined }, OPTIONS))).toEqual(['Les observations sont requises.']);
    expect(messages(v.exit.validate({ ...VALID, notes: '   ' }, OPTIONS))).toEqual(['Les observations sont requises.']);
    expect(messages(v.exit.validate({ ...VALID, notes: 'ok' }, OPTIONS))).toEqual(['Les observations doivent contenir au moins 3 caractères.']);
  });

  it('assigns the driver to the vehicle only on demand, with a designated driver', () => {
    expect(v.exit.validate({ ...VALID, driver_id: 12, assign_driver: true }, OPTIONS).value.assign_driver).toBe(true);
    expect(messages(v.exit.validate({ ...VALID, assign_driver: true }, OPTIONS))).toEqual(["Choisissez le chauffeur à affecter au véhicule."]);
    expect(messages(v.exit.validate({ ...VALID, driver_id: null, assign_driver: true }, OPTIONS))).toEqual(["Choisissez le chauffeur à affecter au véhicule."]);
    expect(messages(v.exit.validate({ ...VALID, assign_driver: 'peut-être' }, OPTIONS))).toEqual(["L'affectation du chauffeur doit être oui ou non."]);
  });

  it('requires the vehicle for an exit', () => {
    expect(messages(v.exit.validate({ ...VALID, vehicle_id: undefined }, OPTIONS))).toEqual(['Le véhicule est requis pour une sortie.']);
    expect(messages(v.exit.validate({ ...VALID, vehicle_id: null }, OPTIONS))).toEqual(['Le véhicule est requis pour une sortie.']);
  });

  it('makes the driver optional (defaults to the one of the vehicle)', () => {
    expect(v.exit.validate({ ...VALID, driver_id: null }, OPTIONS).error).toBeUndefined();
    expect(v.exit.validate({ ...VALID, driver_id: 12 }, OPTIONS).error).toBeUndefined();
    expect(messages(v.exit.validate({ ...VALID, driver_id: 0 }, OPTIONS))).toEqual(['Le chauffeur doit être un nombre positif.']);
  });

  it('requires an explicit answer to « treated »', () => {
    expect(messages(v.exit.validate({ ...VALID, processed: undefined }, OPTIONS))).toEqual(['Indiquez si le conteneur est traité.']);
    expect(v.exit.validate({ ...VALID, processed: true }, OPTIONS).error).toBeUndefined();
  });

  it.each([
    [{ destination_type: undefined }, 'Le type de destination est requis.'],
    [{ destination_type: 'maison' }, 'Le type de destination doit être client, parc, terminal ou autre.'],
    [{ destination_name: undefined }, 'Le nom de la destination est requis.'],
    [{ destination_name: '   ' }, 'Le nom de la destination est requis.'],
    [{ destination_name: 'x'.repeat(151) }, 'Le nom de la destination ne doit pas dépasser 150 caractères.'],
    [{ reason: undefined }, 'Le motif de sortie est requis.'],
    [{ reason: 'vacances' }, 'Le motif doit être livraison, export, transfert, retour_vide ou autre.'],
    [{ notes: 'x'.repeat(501) }, 'Les observations ne doivent pas dépasser 500 caractères.'],
  ])('refuses %j', (patch, message) => {
    expect(messages(v.exit.validate({ ...VALID, ...patch }, OPTIONS))).toEqual([message]);
  });

  describe('export', () => {
    const EXPORT = { ...VALID, reason: 'export', destination_type: 'terminal', destination_name: 'Terminal à conteneurs de Douala' };

    it('requires the vessel', () => {
      expect(messages(v.exit.validate(EXPORT, OPTIONS))).toEqual(['Le navire est requis pour un export.']);
      expect(messages(v.exit.validate({ ...EXPORT, vessel_name: '  ' }, OPTIONS))).toEqual(['Le navire est requis pour un export.']);
    });

    it('accepts vessel and voyage', () => {
      const { error, value } = v.exit.validate({ ...EXPORT, vessel_name: ' MSC Anna ', voyage_number: ' 045E ' }, OPTIONS);
      expect(error).toBeUndefined();
      expect(value.vessel_name).toBe('MSC Anna');
      expect(value.voyage_number).toBe('045E');
    });

    it('keeps the voyage optional', () => {
      expect(v.exit.validate({ ...EXPORT, vessel_name: 'MSC Anna' }, OPTIONS).error).toBeUndefined();
    });
  });

  it('refuses a vessel or a voyage for something that is not an export', () => {
    expect(messages(v.exit.validate({ ...VALID, vessel_name: 'MSC Anna' }, OPTIONS))).toEqual(['Le navire ne concerne que les exports.']);
    expect(messages(v.exit.validate({ ...VALID, voyage_number: '045E' }, OPTIONS))).toEqual(['Le numéro de voyage ne concerne que les exports.']);
  });

  it('requires a precision when the reason is « autre »', () => {
    const other = { ...VALID, reason: 'autre' };
    expect(messages(v.exit.validate(other, OPTIONS))).toEqual(['Précisez le motif de la sortie.']);
    expect(messages(v.exit.validate({ ...other, reason_note: ' ' }, OPTIONS))).toEqual(['Précisez le motif de la sortie.']);
    expect(v.exit.validate({ ...other, reason_note: 'Inspection douane' }, OPTIONS).error).toBeUndefined();
  });

  it('ignores unknown fields such as a forged date or issuer', () => {
    const { value } = v.exit.validate({ ...VALID, occurred_at: '2020-01-01', issued_by: 99, document_number: 'BS-1' }, OPTIONS);
    expect(value).not.toHaveProperty('occurred_at');
    expect(value).not.toHaveProperty('issued_by');
    expect(value).not.toHaveProperty('document_number');
  });
});

describe('returnToYard / cancelExit', () => {
  it('accepts an empty return (outside carrier)', () => {
    expect(v.returnToYard.validate({}, OPTIONS).error).toBeUndefined();
    expect(v.returnToYard.validate({ vehicle_id: 7, driver_id: null }, OPTIONS).error).toBeUndefined();
  });

  it('requires a reason of at least 3 characters to cancel', () => {
    expect(messages(v.cancelExit.validate({}, OPTIONS))).toEqual(["Le motif de l'annulation est requis."]);
    expect(messages(v.cancelExit.validate({ reason: 'ab' }, OPTIONS))).toEqual(["Le motif de l'annulation doit contenir au moins 3 caractères."]);
    expect(v.cancelExit.validate({ reason: 'Erreur de saisie' }, OPTIONS).error).toBeUndefined();
  });
});

describe('shareLink', () => {
  it('defaults to 72 hours', () => {
    expect(v.shareLink.validate({}, OPTIONS).value).toEqual({ expires_in_hours: 72 });
  });

  it.each([[1], [24], [720]])('accepts %i hours', (hours) => {
    expect(v.shareLink.validate({ expires_in_hours: hours }, OPTIONS).error).toBeUndefined();
  });

  it.each([[0], [721], [1.5], ['abc'], [-3]])('refuses %p hours', (hours) => {
    expect(v.shareLink.validate({ expires_in_hours: hours }, OPTIONS).error).toBeDefined();
  });

  it('accepts only fr or en for the language', () => {
    expect(v.shareLink.validate({ language: 'en' }, OPTIONS).error).toBeUndefined();
    expect(messages(v.shareLink.validate({ language: 'de' }, OPTIONS))).toEqual(['La langue doit être fr ou en.']);
  });
});

describe('pdfQuery / suggestionsQuery / params', () => {
  it('reads download=1 as true', () => {
    expect(v.pdfQuery.validate({ download: '1', lang: 'en' }, OPTIONS).value).toEqual({ download: true, lang: 'en' });
    expect(v.pdfQuery.validate({}, OPTIONS).error).toBeUndefined();
    expect(v.pdfQuery.validate({ download: 'oui' }, OPTIONS).error).toBeDefined();
  });

  it('limits the destination search', () => {
    expect(v.suggestionsQuery.validate({ q: 'x'.repeat(101) }, OPTIONS).error).toBeDefined();
    expect(v.suggestionsQuery.validate({ q: '' }, OPTIONS).error).toBeUndefined();
  });

  it('checks the link parameters', () => {
    expect(v.linkParams.validate({ id: '3', linkId: '9' }, OPTIONS).value).toEqual({ id: 3, linkId: 9 });
    expect(v.linkParams.validate({ id: '3', linkId: 'x' }, OPTIONS).error).toBeDefined();
    expect(v.linkParams.validate({ id: '99999999999', linkId: '1' }, OPTIONS).error).toBeDefined();
  });

  it('rejects a malformed public token or verification code before any query', () => {
    expect(v.tokenParams.validate({ token: 'a'.repeat(43) }, OPTIONS).error).toBeUndefined();
    expect(messages(v.tokenParams.validate({ token: 'court' }, OPTIONS))).toEqual(['Lien invalide.']);
    expect(v.verifyParams.validate({ number: 'BS-2026-000123', code: 'ABCDEFGH2345' }, OPTIONS).error).toBeUndefined();
    expect(messages(v.verifyParams.validate({ number: 'BS-26-1', code: 'ABCDEFGH2345' }, OPTIONS))).toEqual(['Numéro de bon invalide.']);
    expect(messages(v.verifyParams.validate({ number: 'BS-2026-000123', code: 'abc' }, OPTIONS))).toEqual(['Code de vérification invalide.']);
  });
});
