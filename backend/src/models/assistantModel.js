const db = require('../config/db');

const CONVERSATIONS = 'assistant_conversations';
const MESSAGES = 'assistant_messages';
const USAGE = 'assistant_usage';
const MENTIONS_MAX = 10;

// Mots de la question qui peuvent être un identifiant : 5 caractères au moins, avec un chiffre ou écrits en
// majuscules (numéro de booking, de conteneur, de dossier, de facture, immatriculation).
function identifierWords(question) {
  const words = question.match(/[A-Za-z0-9]{5,}/g) || [];
  return [...new Set(words.filter((word) => /\d/.test(word) || /^[A-Z]+$/.test(word)).map((word) => word.toUpperCase()))].slice(0, 30);
}

const byIdentifier = (table, column, words, extra = (query) => query) =>
  words.length ? extra(db(table).whereRaw(`upper("${column}") = any(?)`, [words])).select('id', column).limit(MENTIONS_MAX) : [];

/**
 * Entités de la base citées dans la question (mise en jetons avant tout envoi au modèle). Seules les lignes
 * dont le nom ou le numéro figure dans la question sont lues, jamais une table entière.
 */
async function findMentions(question) {
  const text = question.toLowerCase();
  const words = identifierWords(question);
  const notDeleted = (query) => query.whereNull('deleted_at');
  const [clients, bookings, containers, files, invoices, vehicles, drivers] = await Promise.all([
    db('clients')
      .where((query) =>
        query
          .whereRaw('position(lower("name") in ?) > 0', [text])
          .orWhereRaw('position(lower("code") in ?) > 0', [text])
          // Deux premiers mots d'un nom long (« Hauts Plateaux ») : candidat, l'ambiguïté est traitée ensuite.
          .orWhereRaw(
            `array_length(regexp_split_to_array(btrim("name"), '\\s+'), 1) >= 3
             AND position(lower(split_part(regexp_replace(btrim("name"), '\\s+', ' ', 'g'), ' ', 1) || ' ' ||
                                split_part(regexp_replace(btrim("name"), '\\s+', ' ', 'g'), ' ', 2)) in ?) > 0`,
            [text]
          )
      )
      .select('id', 'name', 'code')
      .orderBy('name')
      .limit(MENTIONS_MAX),
    byIdentifier('bookings', 'booking_number', words, notDeleted),
    byIdentifier('containers', 'container_number', words),
    byIdentifier('billing_files', 'number', words),
    byIdentifier('invoices', 'number', words),
    byIdentifier('vehicles', 'plate_number', words, notDeleted),
    db('drivers')
      .whereNull('deleted_at')
      .where((query) =>
        query
          .whereRaw(`position(lower("first_name" || ' ' || "last_name") in ?) > 0`, [text])
          .orWhereRaw(`position(lower("last_name" || ' ' || "first_name") in ?) > 0`, [text])
      )
      .select('id', 'first_name', 'last_name')
      .limit(MENTIONS_MAX),
  ]);
  return { clients, bookings, containers, files, invoices, vehicles, drivers };
}

const createConversation = async (userId, title) =>
  (await db(CONVERSATIONS).insert({ user_id: userId, title }).returning(['id', 'title', 'token_map', 'created_at', 'last_message_at']))[0];

/** Conversation d'un compte (jamais celle d'un autre). */
const findConversation = (id, userId) => db(CONVERSATIONS).where({ id, user_id: userId }).first();

const listConversations = (userId, limit) =>
  db(CONVERSATIONS)
    .where({ user_id: userId })
    .orderBy([
      { column: 'last_message_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .limit(limit)
    .select('id', 'title', 'created_at', 'last_message_at');

const listMessages = (conversationId) => db(MESSAGES).where({ conversation_id: conversationId }).orderBy('id');

/** Derniers messages (texte à jetons) rappelés au modèle, dans l'ordre chronologique. */
async function recentModelTurns(conversationId, limit) {
  // Refus et échecs compris (sans model_text) : le service les résume pour le modèle, sinon il croit qu'une
  // ancienne demande attend toujours sa réponse.
  const rows = await db(MESSAGES)
    .where({ conversation_id: conversationId })
    .orderBy('id', 'desc')
    .limit(limit)
    .select('role', 'model_text', 'status', 'reason');
  return rows.reverse();
}

/** Question et réponse enregistrées ensemble, avec la table des jetons de la conversation. */
async function saveExchange({ conversationId, tokenMap, question, answer }) {
  return db.transaction(async (trx) => {
    await trx(MESSAGES).insert({ conversation_id: conversationId, role: 'user', text: question.text, model_text: question.model_text });
    const [saved] = await trx(MESSAGES)
      .insert({
        conversation_id: conversationId,
        role: 'assistant',
        model_text: answer.model_text,
        status: answer.status,
        reason: answer.reason ?? null,
        candidates: JSON.stringify(answer.candidates ?? []),
        sources: JSON.stringify(answer.sources ?? []),
        tools: JSON.stringify(answer.tools ?? []),
        data_as_of: answer.data_as_of ?? null,
        gemini_calls: answer.gemini_calls ?? 0,
        latency_ms: answer.latency_ms ?? null,
      })
      .returning('*');
    await trx(CONVERSATIONS)
      .where({ id: conversationId })
      .update({ token_map: JSON.stringify(tokenMap), last_message_at: trx.fn.now() });
    return saved;
  });
}

const deleteConversation = (id, userId) => db(CONVERSATIONS).where({ id, user_id: userId }).del();
const deleteAllConversations = (userId) => db(CONVERSATIONS).where({ user_id: userId }).del();

/** Conservation : conversations sans message depuis `days` jours supprimées (messages compris). */
const purgeOlderThan = (days) => db(CONVERSATIONS).whereRaw('"last_message_at" < now() - make_interval(days => ?)', [days]).del();

async function usageOf(userId, day) {
  const row = await db(USAGE).where({ user_id: userId, day }).first('questions', 'gemini_calls');
  return row || { questions: 0, gemini_calls: 0 };
}

async function globalCalls(day) {
  const row = await db(USAGE).where({ day }).sum({ calls: 'gemini_calls' }).first();
  return Number(row?.calls ?? 0);
}

const addUsage = (userId, day, { questions = 0, gemini_calls: calls = 0 }) =>
  db(USAGE)
    .insert({ user_id: userId, day, questions, gemini_calls: calls })
    .onConflict(['user_id', 'day'])
    .merge({
      questions: db.raw('?? + ??', ['assistant_usage.questions', 'excluded.questions']),
      gemini_calls: db.raw('?? + ??', ['assistant_usage.gemini_calls', 'excluded.gemini_calls']),
    });

module.exports = {
  findMentions,
  createConversation,
  findConversation,
  listConversations,
  listMessages,
  recentModelTurns,
  saveExchange,
  deleteConversation,
  deleteAllConversations,
  purgeOlderThan,
  usageOf,
  globalCalls,
  addUsage,
};
