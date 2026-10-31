const express = require('express');
const controller = require('../controllers/invoiceController');
const validate = require('../middlewares/validate');
const { rateLimit } = require('../middlewares/rateLimit');
const { verifyParams } = require('../validations/invoiceValidation');

// Route SANS compte : le couple numéro + code du QR imprimé sur la facture est le seul secret. Elle ne montre
// que l'essentiel pour juger de l'authenticité d'un papier. Débit limité par adresse IP : on ne devine pas un
// code par essais répétés.
const router = express.Router();

const verify = rateLimit({ max: 20, windowMs: 60 * 1000 });

router.get('/invoices/verify/:number/:code', verify, validate(verifyParams, 'params'), controller.publicVerify);

module.exports = router;
