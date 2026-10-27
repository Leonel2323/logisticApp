const { failure } = require('../utils/apiResponse');
const { joiPrefs, formatJoiError } = require('../validations/joiMessages');
const { languageOf } = require('../utils/language');
const { translateMessage } = require('../utils/translate');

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

    if (error) {
      // Chaque message est traduit séparément (ils sont ensuite assemblés en une phrase).
      const language = languageOf(req);
      return failure(res, formatJoiError(error, (message) => translateMessage(message, language)), 400, { translated: true });
    }

    req[source] = value;
    return next();
  };
}

module.exports = validate;
