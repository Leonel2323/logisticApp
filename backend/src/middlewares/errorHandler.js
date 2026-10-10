const { failure } = require('../utils/apiResponse');

// Erreurs PostgreSQL traduites en réponses lisibles, sans jamais renvoyer le SQL
// ni le détail des contraintes (filet de sécurité : les modèles vérifient en amont).
const PG_ERRORS = {
  23503: { status: 409, message: 'Opération impossible : une donnée liée est introuvable ou encore utilisée.' },
  23505: { status: 409, message: 'Cette valeur existe déjà.' },
  23514: { status: 400, message: 'Valeur non autorisée par les règles de la base de données.' },
  23502: { status: 400, message: 'Une valeur obligatoire est manquante.' },
  '22P02': { status: 400, message: 'Format de donnée invalide.' },
  22001: { status: 400, message: 'Une valeur dépasse la longueur autorisée.' },
};

const INTERNAL_ERROR = 'Erreur interne du serveur.';

function notFoundHandler(req, res) {
  return failure(res, `Route introuvable : ${req.method} ${req.originalUrl}`, 404);
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Détail complet côté serveur uniquement.
  console.error(err);

  const pgError = PG_ERRORS[err.code];
  if (pgError) return failure(res, pgError.message, pgError.status);

  // Seules les erreurs métier volontaires (4xx) gardent leur message ; une 5xx
  // ne renvoie jamais son message, même en développement.
  const status = err.status || 500;
  const message = status < 500 && err.message ? err.message : INTERNAL_ERROR;
  return failure(res, message, status);
}

module.exports = { notFoundHandler, errorHandler };
