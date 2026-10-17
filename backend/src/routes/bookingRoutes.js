const express = require('express');
const bookingController = require('../controllers/bookingController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { uploadBookingDocument } = require('../middlewares/uploadExcel');
const { create, update, list } = require('../validations/bookingValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Enregistrée avant le middleware générique `/:id` ci-dessous : sinon
// "shipping-companies" serait intercepté comme une valeur de :id et
// échouerait la validation Joi (qui attend un entier).
router.get('/shipping-companies', requirePermission('bookings:read'), bookingController.shippingCompanies);
router.get('/stats', requirePermission('bookings:read'), bookingController.listStats);
// Document à lire pour pré-remplir une création (aucune écriture) : réservé à qui peut créer.
router.post('/import-document', requirePermission('bookings:create'), uploadBookingDocument, bookingController.readDocument);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('bookings:read'), validate(list, 'query'), bookingController.list);
router.get('/:id', requirePermission('bookings:read'), bookingController.detail);
router.get('/:id/stats', requirePermission('bookings:read'), bookingController.stats);
router.post('/', requirePermission('bookings:create'), validate(create), bookingController.create);
router.put('/:id', requirePermission('bookings:update'), validate(update), bookingController.update);
router.delete('/:id', requirePermission('bookings:delete'), bookingController.remove);

module.exports = router;
