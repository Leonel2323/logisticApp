const Joi = require('joi');
const { passwordSchema, fullName } = require('./userValidation');

// Les e-mails sont enregistrés en minuscules : un seul compte par adresse, quelle que soit la casse.
const emailSchema = Joi.string().trim().lowercase().email().required().messages({
  'string.base': "L'email doit être une chaîne de caractères.",
  'string.empty': "L'email est requis.",
  'string.email': "L'email doit être une adresse valide.",
  'any.required': "L'email est requis.",
});

const login = Joi.object({
  email: emailSchema,
  password: Joi.string().required().messages({
    'string.base': 'Le mot de passe doit être une chaîne de caractères.',
    'string.empty': 'Le mot de passe est requis.',
    'any.required': 'Le mot de passe est requis.',
  }),
});

const changePassword = Joi.object({
  current_password: Joi.string().required().messages({
    'string.base': 'Le mot de passe actuel doit être une chaîne de caractères.',
    'string.empty': 'Le mot de passe actuel est requis.',
    'any.required': 'Le mot de passe actuel est requis.',
  }),
  new_password: passwordSchema('Le nouveau mot de passe')
    .invalid(Joi.ref('current_password'))
    .messages({ 'any.invalid': "Le nouveau mot de passe doit être différent de l'actuel." }),
});

// Mon profil : seul le nom se modifie ici (rôle, statut, délégation : admin uniquement).
const updateProfile = Joi.object({
  full_name: fullName.required(),
});

module.exports = { login, changePassword, updateProfile };
