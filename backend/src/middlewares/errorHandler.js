const { failure } = require('../utils/apiResponse');
const { languageOf } = require('../utils/language');

// Erreurs PostgreSQL traduites en réponses lisibles, sans jamais renvoyer le SQL
// ni le détail des contraintes (filet de sécurité : les modèles vérifient en amont).
const PG_ERRORS = {
  23503: { status: 409, message: 'Opération impossible : une donnée liée est introuvable ou encore utilisée.' },
  23505: { status: 409, message: 'Cette valeur existe déjà.' },
  23514: { status: 400, message: 'Valeur non autorisée par les règles de la base de données.' },
  23502: { status: 400, message: 'Une valeur obligatoire est manquante.' },
  '22P02': { status: 400, message: 'Format de donnée invalide.' },
  22001: { status: 400, message: 'Une valeur dépasse la longueur autorisée.' },
  // Entier hors des limites d'une colonne integer (ex. un id saisi à 10 chiffres).
  22003: { status: 400, message: 'Une valeur numérique dépasse les limites autorisées.' },
  // Caractère NUL (copier-coller) ou impossible à encoder dans un texte, quel que soit le formulaire.
  22021: { status: 400, message: 'Format de donnée invalide.' },
  '22P05': { status: 400, message: 'Format de donnée invalide.' },
};

const INTERNAL_ERROR = 'Erreur interne du serveur.';

function notFoundHandler(req, res) {
  return failure(res, `Route introuvable : ${req.method} ${req.originalUrl}`, 404, { language: languageOf(req) });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const pgError = PG_ERRORS[err.code];
  if (pgError) {
    // Une contrainte en base a arrêté la requête : un contrôle préalable a été contourné
    // (concurrence) ou manque. Une ligne, sans le SQL ni les valeurs.
    console.warn(`[contrainte PostgreSQL ${err.code}] ${req.method} ${req.originalUrl}`);
    return failure(res, pgError.message, pgError.status, { language: languageOf(req) });
  }

  // Seules les erreurs métier volontaires (4xx) gardent leur message ; une 5xx
  // ne renvoie jamais son message, même en développement.
  const status = err.status || 500;
  // Un refus métier (4xx) est attendu : pas de bruit dans les logs. Une 5xx est
  // journalisée en entier (pile comprise), côté serveur uniquement.
  if (status >= 500) console.error(err);
  const message = status < 500 && err.message ? err.message : INTERNAL_ERROR;
  return failure(res, message, status, { language: languageOf(req) });
}

module.exports = { notFoundHandler, errorHandler };
