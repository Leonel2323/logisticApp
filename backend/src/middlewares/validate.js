const { failure } = require('../utils/apiResponse');
const { joiPrefs, formatJoiError } = require('../validations/joiMessages');

/**
 * Builds an Express middleware that validates `req[source]` against a Joi schema.
 * @param {import('joi').Schema} schema
 * @param {'body'|'query'|'params'} source
 */
function validate(schema, source = 'body') {
  return async (req, res, next) => {
    const { error, value } = schema.validate(req[source], {
      ...joiPrefs,
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) return failure(res, formatJoiError(error), 400);

    req[source] = value;
    return next();
  };
}

module.exports = validate;
