const express = require('express');
const controller = require('../controllers/exitDocumentController');
const validate = require('../middlewares/validate');
const { rateLimit } = require('../middlewares/rateLimit');
const { pdfQuery, tokenParams, verifyParams } = require('../validations/exitValidation');

// Routes SANS compte : le jeton d'un lien de partage (256 bits, jamais stocké en clair) ou le couple
// numéro + code du QR est le seul secret. Elles ne montrent que ce que le bon imprimé montre. Débit limité
// par adresse IP : on ne devine pas un jeton ou un code par essais répétés.
const router = express.Router();

const browse = rateLimit({ max: 60, windowMs: 60 * 1000 });
const verify = rateLimit({ max: 20, windowMs: 60 * 1000 });

router.get('/exit-documents/verify/:number/:code', verify, validate(verifyParams, 'params'), controller.publicVerify);
router.get('/exit-documents/:token', browse, validate(tokenParams, 'params'), validate(pdfQuery, 'query'), controller.publicSummary);
router.get('/exit-documents/:token/pdf', browse, validate(tokenParams, 'params'), validate(pdfQuery, 'query'), controller.publicPdf);

module.exports = router;
