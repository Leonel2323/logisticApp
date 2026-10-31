const { list, issue, cancel, pdfQuery, verifyParams } = require('../invoiceValidation');

const options = { abortEarly: true, convert: true, stripUnknown: true };
const check = (schema, value) => schema.validate(value, options);

describe('invoiceValidation', () => {
  it('reads clean list filters, 10 rows by default', () => {
    expect(check(list, { status: 'emise', kind: 'principale', specimen: 'true', client_id: '7' }).value).toEqual({
      status: 'emise',
      kind: 'principale',
      specimen: 'true',
      client_id: 7,
      page: 1,
      limit: 10,
    });
    expect(check(list, { status: 'brouillon' }).error.message).toBe('Le statut doit être : emise, annulee.');
    expect(check(list, { specimen: 'oui' }).error.message).toBe('Le filtre spécimen doit être true ou false.');
  });

  it('takes nothing from the client at issue but the confirmation of an example identity', () => {
    expect(check(issue, { number: 'FAC2600001', gross_total: 1, confirm_example_identity: true }).value).toEqual({ confirm_example_identity: true });
    expect(check(issue, {}).value).toEqual({ confirm_example_identity: false });
  });

  it('requires a reason of at least 5 characters to cancel', () => {
    expect(check(cancel, { reason: '  abc ' }).error.message).toBe('Le motif d’annulation doit contenir au moins 5 caractères.');
    expect(check(cancel, { reason: ' Erreur de client ' }).value).toEqual({ reason: 'Erreur de client' });
  });

  it('accepts a PDF language and the download flag', () => {
    expect(check(pdfQuery, { lang: 'en', download: '1' }).value).toEqual({ lang: 'en', download: true });
    expect(check(pdfQuery, { lang: 'de' }).error).toBeDefined();
  });

  it('accepts a FAC or SPC number and a 12-character code only', () => {
    expect(check(verifyParams, { number: 'SPC2600001', code: 'ABCDEFGH2345' }).error).toBeUndefined();
    expect(check(verifyParams, { number: 'DEB2600001', code: 'ABCDEFGH2345' }).error.message).toBe('Numéro de facture invalide.');
    expect(check(verifyParams, { number: 'FAC2600001', code: 'abc' }).error.message).toBe('Code de vérification invalide.');
  });
});
