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
