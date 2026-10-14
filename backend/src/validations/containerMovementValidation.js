const Joi = require('joi');

// Filtres de GET /container-movements. Aucun schéma d'écriture : l'historique ne s'écrit
// pas par cette ressource (voir containerMovementController).
const list = Joi.object({
  container_id: Joi.number().integer().positive(),
  movement_type: Joi.string().valid('IN', 'OUT'),
  is_cancelled: Joi.boolean(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { list };
