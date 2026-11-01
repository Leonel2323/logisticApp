const healthModel = require('../models/healthModel');
const { success, failure } = require('../utils/apiResponse');

/** Service en marche, sans toucher la base (réponse inchangée). */
function live(req, res) {
  return res.json({ success: true, data: { status: 'ok' } });
}

/** Service prêt : la base répond aussi. 503 sinon, sans détail technique (journalisé côté serveur). */
async function ready(req, res) {
  try {
    await healthModel.pingDatabase();
    return success(res, { status: 'ok', database: 'ok' });
  } catch (err) {
    console.warn(`[santé] base injoignable : ${err.message}`);
    return failure(res, 'Base de données injoignable.', 503);
  }
}

module.exports = { live, ready };
