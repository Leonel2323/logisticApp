const express = require('express');

const authRoutes = require('./authRoutes');
const clientRoutes = require('./clientRoutes');
const vehicleRoutes = require('./vehicleRoutes');
const driverRoutes = require('./driverRoutes');
const containerRoutes = require('./containerRoutes');
const bookingRoutes = require('./bookingRoutes');
const fuelRoutes = require('./fuelRoutes');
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
const settingRoutes = require('./settingRoutes');
const thirdPartyRoutes = require('./thirdPartyRoutes');
const billingItemRoutes = require('./billingItemRoutes');
const billingFileRoutes = require('./billingFileRoutes');

const router = express.Router();

router.get('/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));

router.use('/auth', authRoutes);
router.use('/clients', clientRoutes);
router.use('/vehicles', vehicleRoutes);
router.use('/drivers', driverRoutes);
router.use('/containers', containerRoutes);
router.use('/bookings', bookingRoutes);
router.use('/fuel', fuelRoutes);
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
// Sans compte : lien de partage d'un bon et vérification de son QR (débit limité).
router.use('/public', publicExitRoutes);

module.exports = router;
