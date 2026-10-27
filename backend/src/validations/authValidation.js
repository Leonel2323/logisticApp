const Joi = require('joi');
const { passwordSchema, fullName, language } = require('./userValidation');
const { emailAddress } = require('./emailValidation');

const emailSchema = emailAddress().required();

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

// Mon profil : le nom, la langue et l'adresse e-mail se modifient ici (rôle, statut, délégation : admin
// uniquement). L'e-mail sert d'identifiant de connexion : le mot de passe actuel est exigé pour le changer.
const updateProfile = Joi.object({
  full_name: fullName,
  language,
  email: emailAddress(),
  current_password: Joi.string().messages({
    'string.base': 'Le mot de passe actuel doit être une chaîne de caractères.',
    'string.empty': 'Le mot de passe actuel est requis.',
  }),
})
  .with('email', 'current_password')
  .min(1)
  .messages({
    'object.min': 'Aucune modification à enregistrer.',
    'object.with': "Le mot de passe actuel est requis pour changer d'adresse e-mail.",
  });

module.exports = { login, changePassword, updateProfile };
