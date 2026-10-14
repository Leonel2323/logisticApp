const express = require('express');
const cashTransactionController = require('../controllers/cashTransactionController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, reverse, list } = require('../validations/cashTransactionValidation');
const { idParamSchema } = require('../validations/commonValidation');

// Caisse en ajout seul : aucune route de modification ni de suppression (la base les refuse
// aussi). Une erreur se corrige par une contre-écriture.
const router = express.Router();

router.use(authenticate);

// Avant `/:id` : "balance" serait sinon validé comme un identifiant.
router.get('/balance', requirePermission('cash:read'), cashTransactionController.balance);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('cash:read'), validate(list, 'query'), cashTransactionController.list);
router.get('/:id', requirePermission('cash:read'), cashTransactionController.getOne);
router.post('/', requirePermission('cash:create'), validate(create), cashTransactionController.create);
router.post('/:id/reverse', requirePermission('cash:reverse'), validate(reverse), cashTransactionController.reverse);

module.exports = router;
