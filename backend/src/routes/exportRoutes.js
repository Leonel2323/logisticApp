const express = require('express');
const exportController = require('../controllers/exportController');
const { authenticate } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, list, rename, exportId } = require('../validations/exportValidation');

const router = express.Router();

// « Mes téléchargements » : authentification seule au niveau de la route, comme les brouillons
// (chaque compte ne touche qu'à ses exports). La permission du module exporté est exigée par le
// service à la création, au téléchargement et à la mise à jour : jamais par l'écran seul.
router.use(authenticate);

router.get('/', validate(list, 'query'), exportController.list);
router.post('/', validate(create), exportController.create);
router.get('/:id/file', validate(exportId, 'params'), exportController.download);
router.post('/:id/refresh', validate(exportId, 'params'), exportController.refresh);
router.patch('/:id', validate(exportId, 'params'), validate(rename), exportController.rename);
router.delete('/:id', validate(exportId, 'params'), exportController.remove);

module.exports = router;
