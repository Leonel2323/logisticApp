const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { ids } = require('../validations/notificationValidation');

const router = express.Router();

router.use(authenticate);

// Connecté seulement (sans permission propre) : le contenu dépend des droits de chacun, et les
// écritures ne touchent que l'état de lecture du compte connecté. Une lecture est définitive :
// aucune route ne remet une notification « non lue ».
router.get('/', notificationController.list);
router.post('/read', validate(ids), notificationController.markRead);
router.post('/read-all', notificationController.markAllRead);

module.exports = router;
