const express = require('express');
const containerController = require('../controllers/containerController');
const historyController = require('../controllers/containerHistoryController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list, cancelProcessing, movementParams } = require('../validations/containerValidation');
const { exit, returnToYard, cancelExit, pdfQuery } = require('../validations/exitValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('containers:read'), containerController.listStats);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('containers:read'), validate(list, 'query'), containerController.list);
router.get('/:id', requirePermission('containers:read'), containerController.detail);
router.get('/:id/movements', requirePermission('containers:read'), containerController.movements);
// Historique : rapport d'un mouvement (action « Voir ») et historique complet en PDF (lang, download=1).
router.get('/:id/movements/:movementId', requirePermission('containers:read'), validate(movementParams, 'params'), historyController.movementReport);
router.get('/:id/history/pdf', requirePermission('containers:read'), validate(pdfQuery, 'query'), historyController.historyPdf);
router.post('/', requirePermission('containers:create'), validate(create), containerController.create);
router.put('/:id', requirePermission('containers:update'), validate(update), containerController.update);
router.delete('/:id', requirePermission('containers:delete'), containerController.remove);
router.get('/:id/exit-documents', requirePermission('containers:read'), containerController.exitDocumentsOf);
// Sortie (OUT) + bon de sortie ; retour (IN) ; marquer traité un conteneur déjà sorti.
router.post('/:id/exit', requirePermission('containers:process'), validate(exit), containerController.exit);
router.post('/:id/return', requirePermission('containers:process'), validate(returnToYard), containerController.returnToYard);
router.post('/:id/mark-treated', requirePermission('containers:process'), containerController.markTreated);
// Annulations : réservées à ceux qui peuvent annuler un traitement (admin, superviseur).
router.post('/:id/cancel-exit', requirePermission('containers:unprocess'), validate(cancelExit), containerController.cancelExit);
router.post(
  '/:id/cancel-processing',
  requirePermission('containers:unprocess'),
  validate(cancelProcessing),
  containerController.cancelProcessing
);

module.exports = router;
