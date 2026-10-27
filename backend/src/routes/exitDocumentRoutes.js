const express = require('express');
const controller = require('../controllers/exitDocumentController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { idParamSchema } = require('../validations/commonValidation');
const { pdfQuery, shareLink, linkParams, suggestionsQuery } = require('../validations/exitValidation');

// Bons de sortie des conteneurs (utilisateurs connectés). Lire un bon = lire les conteneurs ; le partager
// ou révoquer un lien = traiter les conteneurs (containers:process). Les routes publiques sont à part
// (publicExitRoutes) : elles n'exigent aucun compte.
const router = express.Router();

router.use(authenticate);

// Avant /:id : sinon « destinations » serait lu comme un identifiant (400).
router.get('/destinations', requirePermission('containers:read'), validate(suggestionsQuery, 'query'), controller.destinations);

router.get('/:id', requirePermission('containers:read'), validate(idParamSchema, 'params'), controller.detail);
router.get('/:id/pdf', requirePermission('containers:read'), validate(idParamSchema, 'params'), validate(pdfQuery, 'query'), controller.pdf);
router.get('/:id/links', requirePermission('containers:process'), validate(idParamSchema, 'params'), controller.listLinks);
router.post('/:id/links', requirePermission('containers:process'), validate(idParamSchema, 'params'), validate(shareLink), controller.createLink);
router.delete('/:id/links/:linkId', requirePermission('containers:process'), validate(linkParams, 'params'), controller.revokeLink);

module.exports = router;
