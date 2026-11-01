const express = require('express');

const authRoutes = require('./authRoutes');
const clientRoutes = require('./clientRoutes');
const vehicleRoutes = require('./vehicleRoutes');
const driverRoutes = require('./driverRoutes');
const containerRoutes = require('./containerRoutes');
const bookingRoutes = require('./bookingRoutes');
const containerMovementRoutes = require('./containerMovementRoutes');
const saleRoutes = require('./saleRoutes');
const cashTransactionRoutes = require('./cashTransactionRoutes');
const expenseRoutes = require('./expenseRoutes');
const chartOfAccountRoutes = require('./chartOfAccountRoutes');
const chatEmbeddingRoutes = require('./chatEmbeddingRoutes');
const importRoutes = require('./importRoutes');
const userRoutes = require('./userRoutes');
const auditRoutes = require('./auditRoutes');
const notificationRoutes = require('./notificationRoutes');
const draftRoutes = require('./draftRoutes');
const exportRoutes = require('./exportRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const exitDocumentRoutes = require('./exitDocumentRoutes');
const publicExitRoutes = require('./publicExitRoutes');
const publicInvoiceRoutes = require('./publicInvoiceRoutes');
const settingRoutes = require('./settingRoutes');
const thirdPartyRoutes = require('./thirdPartyRoutes');
const billingItemRoutes = require('./billingItemRoutes');
const billingFileRoutes = require('./billingFileRoutes');
const invoiceRoutes = require('./invoiceRoutes');
const receiptRoutes = require('./receiptRoutes');
const assistantRoutes = require('./assistantRoutes');

const healthController = require('../controllers/healthController');

const router = express.Router();

// Santé : /health sans la base (inchangé) ; /health/ready vérifie aussi la base (contrôle de l'hébergeur).
router.get('/health', healthController.live);
router.get('/health/ready', healthController.ready);

router.use('/auth', authRoutes);
router.use('/clients', clientRoutes);
router.use('/vehicles', vehicleRoutes);
router.use('/drivers', driverRoutes);
router.use('/containers', containerRoutes);
router.use('/bookings', bookingRoutes);
router.use('/container-movements', containerMovementRoutes);
router.use('/sales', saleRoutes);
router.use('/cash-transactions', cashTransactionRoutes);
router.use('/expenses', expenseRoutes);
router.use('/chart-of-accounts', chartOfAccountRoutes);
router.use('/chat-embeddings', chatEmbeddingRoutes);
router.use('/imports', importRoutes);
router.use('/users', userRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/notifications', notificationRoutes);
router.use('/drafts', draftRoutes);
router.use('/exports', exportRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/exit-documents', exitDocumentRoutes);
router.use('/settings', settingRoutes);
router.use('/third-parties', thirdPartyRoutes);
router.use('/billing-items', billingItemRoutes);
router.use('/billing-files', billingFileRoutes);
router.use('/invoices', invoiceRoutes);
router.use('/receipts', receiptRoutes);
router.use('/assistant', assistantRoutes);
// Sans compte : lien de partage d'un bon, vérification du QR d'un bon ou d'une facture (débit limité).
router.use('/public', publicExitRoutes);
router.use('/public', publicInvoiceRoutes);

module.exports = router;
