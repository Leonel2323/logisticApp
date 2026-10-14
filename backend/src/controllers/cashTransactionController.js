const cashModel = require('../models/cashTransactionModel');
const cashService = require('../services/cashService');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

const NOT_FOUND = 'Écriture de caisse introuvable.';

async function list(req, res, next) {
  try {
    const { data, pagination } = await cashModel.findAll(req.query);
    return success(res, { transactions: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function balance(req, res, next) {
  try {
    return success(res, { balance: await cashModel.getBalance() });
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const transaction = await cashModel.findById(req.params.id);
    if (!transaction) return failure(res, NOT_FOUND, 404);
    return success(res, transaction);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const transaction = await audit.record(
      req,
      {
        action: 'cash.create',
        resource: 'cash',
        details: (t) => ({ transaction_type: t.transaction_type, amount: t.amount, balance_after: t.balance_after }),
      },
      (trx) => cashService.recordEntry(req.user, req.body, trx)
    );
    return success(res, transaction, 201);
  } catch (err) {
    return next(err);
  }
}

async function reverse(req, res, next) {
  try {
    const transaction = await audit.record(
      req,
      {
        action: 'cash.reverse',
        resource: 'cash',
        details: (t) => ({ reversal_of: t.reversal_of, amount: t.amount, reason: t.reversal_reason }),
      },
      (trx) => cashService.reverseEntry(req.user, Number(req.params.id), req.body.reason, trx)
    );
    if (!transaction) return failure(res, NOT_FOUND, 404);
    return success(res, transaction, 201);
  } catch (err) {
    return next(err);
  }
}

// Pas de modification ni de suppression : la caisse est en ajout seul.
module.exports = { list, balance, getOne, create, reverse };
