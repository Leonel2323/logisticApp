const Joi = require('joi');
const validate = require('../validate');

function mockRes() {
  return { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
}

function run(schema, body, source = 'body') {
  const req = { [source]: body };
  const res = mockRes();
  const next = jest.fn();
  validate(schema, source)(req, res, next);
  return { req, res, next, error: res.json.mock.calls[0]?.[0]?.error };
}

describe('validate', () => {
  it('passes the cleaned value to the next middleware', () => {
    const { req, next, res } = run(Joi.object({ page: Joi.number().default(1) }), { extra: 'x' }, 'query');

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(req.query).toEqual({ page: 1 });
  });

  it('answers 400 with French default messages, label without quotes', () => {
    const { res, error } = run(Joi.object({ limit: Joi.number().integer().min(1).max(100) }), { limit: 500 }, 'query');

    expect(res.status).toHaveBeenCalledWith(400);
    expect(error).toBe('limit doit être inférieur ou égal à 100.');
  });

  it.each([
    [Joi.object({ email: Joi.string().email() }), { email: 'pas-un-email' }, 'email doit être une adresse email valide.'],
    [Joi.object({ n: Joi.number() }), { n: 'abc' }, 'n doit être un nombre.'],
    [Joi.object({ n: Joi.number().integer() }), { n: 1.5 }, 'n doit être un entier.'],
    [Joi.object({ s: Joi.string().valid('a', 'b') }), { s: 'c' }, 's doit être l\'une des valeurs suivantes : a, b.'],
    [Joi.object({ s: Joi.string().required() }), {}, 's est requis.'],
    [Joi.object({ s: Joi.string().max(3) }), { s: 'abcd' }, 's ne doit pas dépasser 3 caractères.'],
    [Joi.object({ b: Joi.boolean() }), { b: 'peut-être' }, 'b doit être vrai ou faux.'],
    [Joi.object({ d: Joi.date().iso() }), { d: '10/10/2026' }, 'd doit être une date au format ISO 8601.'],
  ])('translates the default message (%#)', (schema, body, expected) => {
    expect(run(schema, body).error).toBe(expected);
  });

  it('keeps the messages defined in the schema', () => {
    const schema = Joi.object({ type: Joi.string().valid('40FT').messages({ 'any.only': 'Le type doit être 40FT, 20FT ou 10FT.' }) });

    expect(run(schema, { type: '45FT' }).error).toBe('Le type doit être 40FT, 20FT ou 10FT.');
  });

  it('joins several errors into readable sentences', () => {
    const schema = Joi.object({
      booking_number: Joi.string().required().messages({ 'any.required': 'Le numéro de booking est requis.' }),
      shipping_company: Joi.string().required().messages({ 'any.required': 'La compagnie maritime est requise.' }),
    });

    expect(run(schema, {}).error).toBe('Le numéro de booking est requis. La compagnie maritime est requise.');
  });
});

describe('validate — langue du compte', () => {
  function runIn(language, schema, body) {
    const req = { body, headers: {}, user: { language } };
    const res = mockRes();
    validate(schema)(req, res, jest.fn());
    return { error: res.json.mock.calls[0]?.[0]?.error, status: res.status.mock.calls[0]?.[0] };
  }

  it('answers in English for an English account, each message translated before they are joined', () => {
    const schema = Joi.object({ booking_id: Joi.number().required(), limit: Joi.number().integer().min(1) });
    const { error, status } = runIn('en', schema, { limit: 0 });

    expect(status).toBe(400);
    expect(error).toBe('booking_id is required. limit must be greater than or equal to 1.');
  });

  it('translates the messages written in the schemas too', () => {
    const schema = Joi.object({ x: Joi.string().required().messages({ 'any.required': 'Le véhicule est requis pour une sortie.' }) });
    expect(runIn('en', schema, {}).error).toBe('A vehicle is required for an exit.');
  });

  it('stays in French for a French account', () => {
    const { error } = runIn('fr', Joi.object({ booking_id: Joi.number().required() }), {});
    expect(error).toBe('booking_id est requis.');
  });

  it('keeps an untranslated message in French while the others are translated', () => {
    const schema = Joi.object({
      a: Joi.string().required().messages({ 'any.required': 'Phrase non traduite.' }),
      b: Joi.number().required(),
    });
    expect(runIn('en', schema, {}).error).toBe('Phrase non traduite. b is required.');
  });
});
