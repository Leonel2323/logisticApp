const bookingModel = require('../models/bookingModel');
const { buildBookingStats } = require('../services/bookingStatsService');
const audit = require('../services/auditService');
const { extractBookingDocument } = require('../services/bookingDocumentService');
const { success, failure } = require('../utils/apiResponse');

async function list(req, res, next) {
  try {
    const { data, pagination } = await bookingModel.findAll(req.query);
    return success(res, { bookings: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const booking = await bookingModel.findById(req.params.id);
    if (!booking) return failure(res, 'Réservation introuvable.', 404);
    return success(res, booking);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const booking = await audit.record(
      req,
      { action: 'booking.create', resource: 'bookings', details: (b) => ({ booking_number: b.booking_number, client_id: b.client_id }) },
      (trx) => bookingModel.create({ ...req.body, created_by: req.user.id }, trx)
    );
    return success(res, booking, 201);
  } catch (err) {
    return next(err);
  }
}

// Le journal garde l'ancienne valeur de chaque champ modifié et l'auteur du booking : la
// notification « modifié par un autre compte » en est tirée (notificationService).
async function update(req, res, next) {
  try {
    let snapshot = null;
    const booking = await audit.record(
      req,
      {
        action: 'booking.update',
        resource: 'bookings',
        resourceId: req.params.id,
        details: () => {
          const { id: _id, created_by: createdBy = null, ...before } = snapshot ?? {};
          return { changes: req.body, before, created_by: createdBy };
        },
      },
      async (trx) => {
        snapshot = await bookingModel.findSnapshot(req.params.id, Object.keys(req.body), trx);
        return bookingModel.update(req.params.id, req.body, trx);
      }
    );
    if (!booking) return failure(res, 'Réservation introuvable.', 404);
    return success(res, booking);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const booking = await audit.record(
      req,
      {
        action: 'booking.delete',
        resource: 'bookings',
        resourceId: req.params.id,
        // label et created_by : la notification à l'auteur du booking.
        details: (b) => ({ booking_number: b.booking_number, label: b.booking_number, created_by: b.created_by ?? null }),
      },
      (trx) => bookingModel.remove(req.params.id, trx)
    );
    if (!booking) return failure(res, 'Réservation introuvable.', 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

async function stats(req, res, next) {
  try {
    const rows = await bookingModel.getStats(req.params.id);
    const bookingStats = buildBookingStats(rows);
    if (!bookingStats) return failure(res, 'Réservation introuvable.', 404);
    return success(res, bookingStats);
  } catch (err) {
    return next(err);
  }
}

// Indicateurs de la liste (cartes de filtrage de l'écran) : bookings par statut, conteneurs restants.
async function listStats(req, res, next) {
  try {
    return success(res, await bookingModel.getListStats());
  } catch (err) {
    return next(err);
  }
}

async function shippingCompanies(req, res, next) {
  try {
    const companies = await bookingModel.listShippingCompanies();
    return success(res, companies);
  } catch (err) {
    return next(err);
  }
}

// Lecture d'un document (Excel ou PDF généré) pour pré-remplir la création : rien n'est enregistré.
async function readDocument(req, res, next) {
  try {
    return success(res, await extractBookingDocument(req.file));
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, remove, stats, listStats, shippingCompanies, readDocument };
