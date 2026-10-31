const assistantService = require('../services/assistantService');
const { success } = require('../utils/apiResponse');
const { languageOf } = require('../utils/language');

// Assistant de consultation (lecture seule). Chaque fonction de l'assistant rappelle les routes de l'API avec
// l'en-tête Authorization de la requête : les droits sont ceux de l'écran, jamais ceux d'un compte technique.

/** POST /api/assistant/messages : une question, dans une nouvelle conversation ou une conversation du compte. */
async function ask(req, res, next) {
  try {
    const data = await assistantService.ask({
      user: req.user,
      authorization: req.headers.authorization,
      lang: languageOf(req),
      question: req.body.question,
      conversationId: req.body.conversation_id,
    });
    return success(res, data);
  } catch (err) {
    return next(err);
  }
}

/** GET /api/assistant/status : service ChatBrain (réveil compris), quota du jour, questions rapides. */
async function status(req, res, next) {
  try {
    return success(res, await assistantService.status(req.user));
  } catch (err) {
    return next(err);
  }
}

/** POST /api/assistant/quick : question rapide, sans le modèle (disponible quand le quota est épuisé). */
async function quick(req, res, next) {
  try {
    const data = await assistantService.quick(req.body.key, { user: req.user, authorization: req.headers.authorization, lang: languageOf(req) });
    return success(res, data);
  } catch (err) {
    return next(err);
  }
}

/** GET /api/assistant/conversations : conversations du compte, les plus récentes d'abord. */
async function listConversations(req, res, next) {
  try {
    return success(res, await assistantService.listConversations(req.user));
  } catch (err) {
    return next(err);
  }
}

/** GET /api/assistant/conversations/:id : une conversation du compte et ses messages. */
async function conversation(req, res, next) {
  try {
    return success(res, await assistantService.conversationOf(req.user, req.params.id, languageOf(req)));
  } catch (err) {
    return next(err);
  }
}

/** DELETE /api/assistant/conversations/:id : effacement définitif d'une conversation du compte. */
async function removeConversation(req, res, next) {
  try {
    await assistantService.deleteConversation(req.user, req.params.id);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

/** DELETE /api/assistant/conversations : effacement définitif de tout l'historique du compte. */
async function removeAllConversations(req, res, next) {
  try {
    return success(res, { deleted: await assistantService.deleteAllConversations(req.user) });
  } catch (err) {
    return next(err);
  }
}

module.exports = { ask, status, quick, listConversations, conversation, removeConversation, removeAllConversations };
