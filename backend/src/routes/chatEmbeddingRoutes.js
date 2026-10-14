const express = require('express');
const chatEmbeddingController = require('../controllers/chatEmbeddingController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/chatEmbeddingValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('embeddings:read'), chatEmbeddingController.list);
router.get('/:id', requirePermission('embeddings:read'), chatEmbeddingController.getOne);
router.post('/', requirePermission('embeddings:create'), validate(create), chatEmbeddingController.create);
router.put('/:id', requirePermission('embeddings:update'), validate(update), chatEmbeddingController.update);
router.delete('/:id', requirePermission('embeddings:delete'), chatEmbeddingController.remove);

module.exports = router;
