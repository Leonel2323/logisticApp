const express = require('express');
const draftController = require('../controllers/draftController');
const { authenticate } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list } = require('../validations/draftValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

// Brouillons de création (« Continuer plus tard ») : authentification seule ; le droit de
// créer chaque ressource et la propriété du brouillon sont vérifiés par draftService.
router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', validate(list, 'query'), draftController.list);
router.get('/:id', draftController.detail);
router.post('/', validate(create), draftController.create);
router.put('/:id', validate(update), draftController.update);
router.delete('/:id', draftController.remove);

module.exports = router;
