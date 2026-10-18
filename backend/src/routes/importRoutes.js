const express = require('express');
const importController = require('../controllers/importController');
const importFileController = require('../controllers/importFileController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { uploadExcel, uploadImportFile } = require('../middlewares/uploadExcel');
const { excel, fileList, fileId, shareParams, share, recipients } = require('../validations/importValidation');

const router = express.Router();

router.use(authenticate);

// Toute la page d'import : administrateurs et superviseurs avec import délégué.
const canImport = requirePermission('imports:create');

// Import Excel direct (aperçu ou import en un envoi) : conservé pour les outils existants. Le
// mode est validé avant de recevoir le fichier pour ne pas lire un upload refusé ensuite.
router.post('/excel', canImport, validate(excel, 'query'), uploadExcel, importController.excel);

// Historique des fichiers : analyse conservée, import depuis la copie, téléchargement,
// partage et suppression (sans effet sur les données importées).
router.get('/files', canImport, validate(fileList, 'query'), importFileController.list);
router.get('/files/stats', canImport, importFileController.stats);
router.post('/files', canImport, uploadImportFile, importFileController.upload);
router.get('/recipients', canImport, validate(recipients, 'query'), importFileController.recipients);
router.get('/files/:id', canImport, validate(fileId, 'params'), importFileController.detail);
router.get('/files/:id/download', canImport, validate(fileId, 'params'), importFileController.download);
router.post('/files/:id/import', canImport, validate(fileId, 'params'), importFileController.commit);
router.post('/files/:id/shares', canImport, validate(fileId, 'params'), validate(share), importFileController.share);
router.delete('/files/:id/shares/:userId', canImport, validate(shareParams, 'params'), importFileController.unshare);
router.delete('/files/:id', canImport, validate(fileId, 'params'), importFileController.remove);

module.exports = router;
