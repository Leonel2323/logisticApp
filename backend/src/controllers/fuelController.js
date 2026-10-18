const fuelModel = require('../models/fuelModel');
const audit = require('../services/auditService');
const { hasPermission } = require('../config/permissions');
const { buildFuelCsv, exportFileName } = require('../services/fuelExportService');
const { success, failure } = require('../utils/apiResponse');

const NOT_FOUND = 'Transaction de carburant introuvable.';
const VEHICLE_NOT_FOUND = 'Véhicule introuvable.';
const RESOURCE = 'fuel_transactions';

// Champs suivis par le journal d'audit d'une modification.
const AUDITED_FIELDS = ['vehicle_id', 'quantity_liters', 'amount', 'mileage', 'station', 'transaction_date'];

// req.params est relu par chaque route (texte) : l'id validé est converti ici.
const transactionId = (req) => Number(req.params.id);

// ---------------------------------------------------------------------------
// Détection de fraude : les verdicts ne sont montrés qu'aux détenteurs de fuel:anomalies.
// Celui qui saisit les tickets ne doit pas apprendre où passent les seuils. Filtré ici,
// côté serveur : masquer à l'écran ne suffirait pas.
// ---------------------------------------------------------------------------

const seesAnomalies = (req) => hasPermission(req.user, 'fuel:anomalies');

function without(object, key) {
  const { [key]: _omitted, ...rest } = object;
  return rest;
}

function transactionFor(req, transaction) {
  return seesAnomalies(req) ? transaction : without(transaction, 'anomalies');
}

function statsFor(req, stats) {
  if (seesAnomalies(req)) return stats;
  const visible = without(stats, 'anomalies_count');
  if (Array.isArray(stats.monthly)) visible.monthly = stats.monthly.map((month) => without(month, 'anomalies_count'));
  return visible;
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

async function list(req, res, next) {
  try {
    const { data, pagination } = await fuelModel.findAll(req.query);
    return success(res, { transactions: data.map((t) => transactionFor(req, t)), pagination });
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const transaction = await fuelModel.findById(transactionId(req));
    if (!transaction) return failure(res, NOT_FOUND, 404);
    return success(res, transactionFor(req, transaction));
  } catch (err) {
    return next(err);
  }
}

async function stats(req, res, next) {
  try {
    return success(res, statsFor(req, await fuelModel.getStats(req.query)));
  } catch (err) {
    return next(err);
  }
}

async function statsByVehicle(req, res, next) {
  try {
    const result = await fuelModel.getStatsByVehicle(Number(req.params.vehicleId), { months: req.query.months });
    if (!result) return failure(res, VEHICLE_NOT_FOUND, 404);
    return success(res, statsFor(req, result));
  } catch (err) {
    return next(err);
  }
}

// Route réservée à fuel:anomalies : les verdicts sont renvoyés tels quels.
async function anomalies(req, res, next) {
  try {
    const { data, pagination } = await fuelModel.detectAnomalies(null, req.query);
    return success(res, { transactions: data, pagination });
  } catch (err) {
    return next(err);
  }
}

// Stations connues : filtre de la liste et suggestions du formulaire (une seule orthographe).
async function stations(req, res, next) {
  try {
    return success(res, { stations: await fuelModel.getStations() });
  } catch (err) {
    return next(err);
  }
}

/**
 * Export CSV des transactions filtrées (sans pagination). La colonne des anomalies n'est
 * écrite que pour fuel:anomalies ; l'export des seules suspectes leur est réservé (403).
 * Une sortie de données financières est tracée au journal d'audit.
 */
async function exportCsv(req, res, next) {
  try {
    const { suspicious = false, ...filters } = req.query;
    if (suspicious && !seesAnomalies(req)) {
      return failure(res, 'Accès refusé : seuls un administrateur ou un superviseur voient les anomalies.', 403);
    }
    const transactions = await fuelModel.exportRows(filters, { suspiciousOnly: suspicious });
    const csv = buildFuelCsv(transactions, { withAnomalies: seesAnomalies(req) });
    await audit.logSafely({
      userId: req.user?.id ?? null,
      action: 'fuel.export',
      resource: RESOURCE,
      details: { filters, suspicious_only: suspicious, rows: transactions.length },
      ip: req.ip ?? null,
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${exportFileName(filters)}"`);
    return res.status(200).send(csv);
  } catch (err) {
    return next(err);
  }
}

// ---------------------------------------------------------------------------
// Écriture : chaque écriture et son entrée d'audit sont enregistrées dans UNE transaction.
// ---------------------------------------------------------------------------

/** Champs réellement modifiés : { champ: { from, to } } (plaques en plus si le véhicule change). */
function changesBetween(before, after) {
  const changes = {};
  AUDITED_FIELDS.forEach((field) => {
    const from = before[field] ?? null;
    const to = after[field] ?? null;
    if (from !== to) changes[field] = { from, to };
  });
  if (changes.vehicle_id) {
    changes.vehicle_id.from_plate_number = before.vehicle?.plate_number ?? null;
    changes.vehicle_id.to_plate_number = after.vehicle?.plate_number ?? null;
  }
  return changes;
}

async function create(req, res, next) {
  try {
    const transaction = await audit.record(
      req,
      {
        action: 'fuel.create',
        resource: RESOURCE,
        details: (t) => ({
          vehicle_id: t.vehicle_id,
          plate_number: t.vehicle?.plate_number ?? null,
          quantity_liters: t.quantity_liters,
          amount: t.amount,
          mileage: t.mileage,
          station: t.station ?? null,
          transaction_date: t.transaction_date,
        }),
      },
      // L'auteur est toujours l'utilisateur connecté, jamais une valeur du corps.
      (trx) => fuelModel.create({ ...req.body, created_by: req.user.id }, trx)
    );
    return success(res, transactionFor(req, transaction), 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const id = transactionId(req);
    const result = await audit.record(
      req,
      {
        action: 'fuel.update',
        resource: RESOURCE,
        resourceId: id,
        // label et created_by : la notification à l'auteur du plein quand un autre compte le modifie.
        details: ({ transaction, changes, createdBy }) => ({
          plate_number: transaction.vehicle?.plate_number ?? null,
          changes,
          label: transaction.vehicle?.plate_number ?? null,
          transaction_date: transaction.transaction_date,
          created_by: createdBy,
        }),
        // Aucune valeur changée : rien n'a été écrit, rien à journaliser.
        skip: ({ changes }) => Object.keys(changes).length === 0,
      },
      async (trx) => {
        const before = await fuelModel.findById(id, trx);
        if (!before) return null;
        const transaction = await fuelModel.update(id, req.body, trx);
        if (!transaction) return null;
        return { transaction, changes: changesBetween(before, transaction), createdBy: before.created_by ?? null };
      }
    );
    if (!result) return failure(res, NOT_FOUND, 404);
    return success(res, transactionFor(req, result.transaction));
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = transactionId(req);
    const deleted = await audit.record(
      req,
      {
        action: 'fuel.delete',
        resource: RESOURCE,
        resourceId: id,
        details: (t) => ({
          vehicle_id: t.vehicle_id,
          quantity_liters: t.quantity_liters,
          amount: t.amount,
          mileage: t.mileage,
          station: t.station ?? null,
          transaction_date: t.transaction_date,
          label: t.vehicle?.plate_number ?? null,
          created_by: t.created_by ?? null,
        }),
      },
      (trx) => fuelModel.remove(id, trx)
    );
    if (!deleted) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, getOne, stats, statsByVehicle, anomalies, stations, exportCsv, create, update, remove };
