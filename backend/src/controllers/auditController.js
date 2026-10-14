const auditLogModel = require('../models/auditLogModel');
const { success } = require('../utils/apiResponse');

async function list(req, res, next) {
  try {
    const { data, pagination } = await auditLogModel.findAll(req.query);
    return success(res, { logs: data, pagination });
  } catch (err) {
    return next(err);
  }
}

module.exports = { list };
