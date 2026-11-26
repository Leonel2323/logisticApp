// Assistant de consultation : une question, de la saisie à la réponse affichée.
//   quota du compte → conversation (la sienne seulement) → mise en jetons → ChatBrain (Gemini) choisit des
//   fonctions → chaque fonction appelle sa route GET avec le jeton de la personne → résultats projetés en
//   jetons → réponse rédigée en jetons, contrôlée (aucun chiffre inventé), rendue avec les vraies valeurs.
// Rien n'est écrit dans les données métier ; seuls l'historique, la consommation et le journal le sont.

const model = require('../models/assistantModel');
const brain = require('./assistant/brainClient');
const { createCaller } = require('./assistant/internalApi');
const { declarationsFor, runTool, CONTROL_NAMES, CONTROL_TOOLS } = require('./assistant/catalog');
const { TokenMap, ENTITY_PAGES } = require('./assistant/tokenMap');
const { maskQuestion } = require('./assistant/questionMasker');
const { checkAnswer } = require('./assistant/answerCheck');
const { textsOf } = require('./assistant/texts');
const { quickQuestionsFor, runQuick } = require('./assistant/quickQuestions');
const audit = require('./auditService');
const { todayInDouala } = require('../validations/dates');
const { ASSISTANT } = require('../constants/assistant');

const TITLE_MAX = 80;
// Appels de données par étape : au-delà, le modèle est probablement en boucle.
const CALLS_PER_STEP = 4;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const titleOf = (question) => {
  const flat = question.replace(/\s+/g, ' ').trim();
  return flat.length > TITLE_MAX ? `${flat.slice(0, TITLE_MAX - 1)}…` : flat;
};

const reserveReached = (calls) => calls >= Math.ceil(ASSISTANT.GLOBAL_DAILY_CALLS * ASSISTANT.GLOBAL_RESERVE_RATIO);

function uniqueSources(sources) {
  const seen = new Set();
  return sources.filter((source) => (seen.has(source.href) ? false : seen.add(source.href)));
}

/** Contrôle d'une fonction de conduite ; renvoie la réponse ou null si les paramètres sont invalides. */
function conclude(controlCall, context) {
  const tool = CONTROL_TOOLS.find((candidate) => candidate.name === controlCall.name);
  const { error, value } = tool.schema.validate(controlCall.args ?? {}, { stripUnknown: true });
  if (error) return null;
  if (tool.name === 'refuser') return { status: 'refus', reason: value.motif };
  const text = tool.name === 'rediger_reponse' ? value.texte : value.question;
  if (!checkAnswer(text, context).ok) return null;
  return { status: tool.name === 'rediger_reponse' ? 'ok' : 'precision', model_text: text.trim() };
}

/** Résumé, pour le modèle, d'une réponse sans texte rédigé (refus, échec, demande de précision). */
function summaryOf({ status, reason }) {
  if (status === 'refus') return `(réponse précédente : refus, motif ${reason || 'non_disponible'})`;
  if (status === 'degrade') return '(réponse précédente : assistant limité pour aujourd’hui)';
  if (status === 'precision') return '(réponse précédente : demande de précision)';
  return '(réponse précédente : aucune réponse fiable)';
}

/**
 * Derniers échanges vus par le modèle. Chaque réponse y figure, refus compris : sans elles, une suite de
 * messages (« supprime un client », « ok », « qui es-tu ? ») se lit comme une seule demande, refusée à chaque fois.
 * Une question jamais envoyée au modèle (nom ambigu, en clair) est omise avec sa réponse.
 */
function historyTurns(rows) {
  const turns = [];
  let skipReply = false;
  for (const row of rows) {
    if (row.role === 'user') {
      skipReply = row.model_text == null;
      if (!skipReply) turns.push({ role: 'user', text: row.model_text });
    } else if (skipReply) {
      skipReply = false;
    } else {
      turns.push({ role: 'assistant', text: row.model_text ?? summaryOf(row) });
    }
  }
  return turns;
}

/** Dialogue avec ChatBrain : 3 appels au plus, puis réponse, refus ou message d'échec. */
async function converse({ user, authorization, tm, masked, lang, today, conversationId }) {
  const tools = declarationsFor(user);
  const history = historyTurns(await model.recentModelTurns(conversationId, ASSISTANT.HISTORY_MESSAGES));
  const turn = [{ role: 'user', text: masked }];
  const call = createCaller(authorization);
  const used = [];
  const sources = [];
  let sent = '';
  let dataAsOf = null;
  let calls = 0;
  let sourceDown = false;

  // Une source en panne a empêché la réponse : « momentanément indisponible », jamais « dans aucun écran ».
  const settle = (answer) =>
    sourceDown && (answer.status === 'erreur' || (answer.status === 'refus' && answer.reason === 'non_disponible'))
      ? { status: 'erreur', reason: 'indisponible' }
      : answer;
  const outcome = (answer) => ({ ...settle(answer), tools: used, sources: uniqueSources(sources), data_as_of: dataAsOf, gemini_calls: calls });

  for (let index = 0; index < ASSISTANT.MAX_BRAIN_STEPS; index += 1) {
    let out;
    calls += 1;
    try {
      out = await brain.step({ lang, tools, history, turn: [...turn] });
    } catch (err) {
      if (!(err instanceof brain.BrainError)) throw err;
      return outcome(err.code === 'quota' ? { status: 'degrade', reason: 'quota' } : { status: 'erreur', reason: err.code });
    }
    const dataCalls = out.calls.filter((candidate) => !CONTROL_NAMES.includes(candidate.name));
    if (!dataCalls.length) {
      const control = out.calls.find((candidate) => CONTROL_NAMES.includes(candidate.name));
      const answer = control && conclude(control, { tm, question: masked, sent });
      return outcome(answer || { status: 'erreur', reason: 'reponse' });
    }
    turn.push({ role: 'model', provider_turn: out.provider_turn });
    const results = [];
    for (const [position, dataCall] of dataCalls.entries()) {
      // Chaque appel reçoit une réponse (le fournisseur l'exige) ; au-delà de la limite, sans exécution.
      const { result, sources: found } =
        position < CALLS_PER_STEP ? await runTool(dataCall.name, dataCall.args, { user, call, tm, today }) : { result: { erreur: 'trop_d_appels' }, sources: [] };
      if (result.erreur === 'indisponible') sourceDown = true;
      if (!result.erreur && dataCall.name !== 'aide') {
        used.push(dataCall.name);
        sources.push(...found);
        dataAsOf = new Date().toISOString();
      }
      results.push({ name: dataCall.name, ...(dataCall.id && { id: dataCall.id }), response: result });
    }
    sent += JSON.stringify(results);
    turn.push({ role: 'tool', results });
  }
  return outcome({ status: 'erreur', reason: 'reponse' });
}

/** Texte affiché d'une réponse : fixe (refus, panne) ou rédigé à jetons puis rendu avec les vraies valeurs. */
function present(message, tokenState, lang) {
  const texts = textsOf(lang);
  const tm = new TokenMap(tokenState);
  const base = { id: message.id, role: message.role, created_at: message.created_at };
  if (message.role === 'user') return { ...base, text: message.text };

  const candidates = (message.candidates || []).map((candidate) => ({
    label: candidate.label,
    fragment: candidate.fragment,
    ...(ENTITY_PAGES[candidate.kind] && candidate.id != null && { href: `${ENTITY_PAGES[candidate.kind]}${candidate.id}` }),
  }));
  let parts;
  if (message.status === 'precision' && message.candidates?.length) {
    parts = [{ type: 'text', text: texts.precision(message.candidates[0].fragment) }];
  } else if (message.status === 'refus') {
    parts = [{ type: 'text', text: texts.refus[message.reason] || texts.refus.non_disponible }];
  } else if (message.status === 'degrade') {
    parts = [{ type: 'text', text: texts.degrade[message.reason] || texts.degrade.quota }];
  } else if (message.status === 'erreur') {
    parts = [{ type: 'text', text: texts.erreur[message.reason] || texts.erreur.reponse }];
  } else {
    parts = tm.render(message.model_text || '', lang);
  }
  return {
    ...base,
    status: message.status,
    reason: message.reason ?? null,
    parts,
    candidates,
    sources: message.sources || [],
    data_as_of: message.data_as_of ?? null,
  };
}

async function quotaOf(userId, today) {
  const [usage, globalCalls] = await Promise.all([model.usageOf(userId, today), model.globalCalls(today)]);
  const limit = ASSISTANT.DAILY_QUESTIONS_PER_USER;
  return { used: usage.questions, limit, remaining: Math.max(0, limit - usage.questions), reserve_reached: reserveReached(globalCalls) };
}

/**
 * @param {{ user: object, authorization: string, lang: 'fr' | 'en', question: string, conversationId?: number }} input
 */
async function ask({ user, authorization, lang, question, conversationId }) {
  const started = Date.now();
  const today = todayInDouala();
  const quota = await quotaOf(user.id, today);
  if (quota.remaining === 0) {
    throw httpError(429, 'Vous avez atteint le nombre de questions du jour. Les questions rapides restent disponibles.');
  }

  let conversation;
  if (conversationId) {
    conversation = await model.findConversation(conversationId, user.id);
    if (!conversation) throw httpError(404, 'Conversation introuvable.');
  } else {
    await model.purgeOlderThan(ASSISTANT.RETENTION_DAYS);
    conversation = await model.createConversation(user.id, titleOf(question));
  }

  const tm = new TokenMap(conversation.token_map);
  const mentions = await model.findMentions(question);
  const { text: masked, ambiguous } = maskQuestion(question, mentions, tm, lang);

  let answer;
  if (ambiguous.length) {
    const [first] = ambiguous;
    answer = {
      status: 'precision',
      candidates: first.candidates.map((candidate) => ({ ...candidate, fragment: first.fragment })),
      tools: [],
      sources: [],
      gemini_calls: 0,
    };
  } else if (quota.reserve_reached) {
    answer = { status: 'degrade', reason: 'reserve', tools: [], sources: [], gemini_calls: 0 };
  } else {
    answer = await converse({ user, authorization, tm, masked, lang, today, conversationId: conversation.id });
  }
  answer.latency_ms = Date.now() - started;

  await model.addUsage(user.id, today, { questions: 1, gemini_calls: answer.gemini_calls });
  const saved = await model.saveExchange({
    conversationId: conversation.id,
    tokenMap: tm.toJSON(),
    question: { text: question, model_text: ambiguous.length ? null : masked },
    answer,
  });
  // Journal : qui a interrogé quoi, jamais le contenu.
  await audit.logSafely({
    userId: user.id,
    action: 'assistant.question',
    resource: 'assistant',
    resourceId: conversation.id,
    details: { status: answer.status, tools: answer.tools },
  });

  return {
    conversation: { id: conversation.id, title: conversation.title },
    message: present(saved, tm.toJSON(), lang),
    quota: { ...quota, used: quota.used + 1, remaining: Math.max(0, quota.remaining - 1) },
  };
}

/** État pour l'interface : service ChatBrain, quota, questions rapides. */
async function status(user) {
  const [brainState, quota] = await Promise.all([brain.health(), quotaOf(user.id, todayInDouala())]);
  return { brain: brainState, quota, quick: quickQuestionsFor(user) };
}

const quick = (key, { user, authorization, lang }) => runQuick(key, { user, call: createCaller(authorization), lang });

const listConversations = (user) => model.listConversations(user.id, ASSISTANT.CONVERSATIONS_LIST_MAX);

async function conversationOf(user, id, lang) {
  const conversation = await model.findConversation(id, user.id);
  if (!conversation) throw httpError(404, 'Conversation introuvable.');
  const messages = await model.listMessages(id);
  return {
    conversation: { id: conversation.id, title: conversation.title, created_at: conversation.created_at, last_message_at: conversation.last_message_at },
    messages: messages.map((message) => present(message, conversation.token_map, lang)),
  };
}

async function deleteConversation(user, id) {
  const count = await model.deleteConversation(id, user.id);
  if (!count) throw httpError(404, 'Conversation introuvable.');
}

const deleteAllConversations = (user) => model.deleteAllConversations(user.id);

module.exports = { ask, present, status, quick, listConversations, conversationOf, deleteConversation, deleteAllConversations };
