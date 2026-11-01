const express = require('express');
const assistantController = require('../controllers/assistantController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { rateLimit } = require('../middlewares/rateLimit');
const { ask, quick, conversationParams } = require('../validations/assistantValidation');

const router = express.Router();

// Assistant de consultation : lecture seule (assistant:read). Chaque fonction de l'assistant exige ensuite la
// permission de sa propre route ; l'historique ne concerne que les conversations du compte.
router.use(authenticate);

// Rafales de questions : freinées avant d'atteindre le quota gratuit du modèle. Comptées par personne
// (authenticate précède) : derrière l'hébergeur ou au bureau, plusieurs personnes partagent une adresse.
const burst = rateLimit({ max: 20, windowMs: 60 * 1000, key: (req) => `compte:${req.user.id}` });
const canRead = requirePermission('assistant:read');

router.get('/status', canRead, assistantController.status);
router.post('/messages', canRead, burst, validate(ask), assistantController.ask);
router.post('/quick', canRead, burst, validate(quick), assistantController.quick);
router.get('/conversations', canRead, assistantController.listConversations);
router.delete('/conversations', canRead, assistantController.removeAllConversations);
router.get('/conversations/:id', canRead, validate(conversationParams, 'params'), assistantController.conversation);
router.delete('/conversations/:id', canRead, validate(conversationParams, 'params'), assistantController.removeConversation);

module.exports = router;
