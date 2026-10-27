const Joi = require('joi');

// 254 caractères : la limite de la norme (RFC 5321) ; la colonne en accepte 255.
const EMAIL_MAX = 254;

/**
 * Règle unique de l'adresse e-mail, partagée par tous les modules (comptes, connexion, clients,
 * chauffeurs, profil) : espaces retirés, minuscules (une seule adresse par compte, quelle que
 * soit la casse), format strict, 254 caractères au plus. L'appelant ajoute `.required()` ou
 * `.allow('', null)` selon que le champ est obligatoire ou facultatif.
 */
function emailAddress() {
  return Joi.string()
    .trim()
    .lowercase()
    .max(EMAIL_MAX)
    .email()
    .messages({
      'string.base': "L'adresse e-mail doit être une chaîne de caractères.",
      'string.empty': "L'adresse e-mail est requise.",
      'string.email': "L'adresse e-mail n'est pas valide.",
      // Texte littéral : le catalogue anglais le retrouve dans le code (EMAIL_MAX = 254).
      'string.max': "L'adresse e-mail ne doit pas dépasser 254 caractères.",
      'any.required': "L'adresse e-mail est requise.",
    });
}

module.exports = { emailAddress, EMAIL_MAX };
