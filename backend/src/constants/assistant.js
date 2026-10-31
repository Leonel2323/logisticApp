// Assistant de consultation (lecture seule). Voir CLAUDE.md, « Assistant de consultation ».
// Les plafonds se règlent par variables d'environnement (quota gratuit de Gemini à lire dans la console
// AI Studio) ; les valeurs par défaut sont prudentes.

const positive = (value, fallback) => {
  const number = Number.parseInt(value, 10);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
};

const ASSISTANT = Object.freeze({
  QUESTION_MAX: 500,
  ANSWER_MAX: 2000,
  // Appels à Gemini pour une question : choisir les fonctions, puis rédiger ; 3 au plus.
  MAX_BRAIN_STEPS: 3,
  LIST_MAX: 10,
  // Tours précédents (questions et réponses à jetons) rappelés au modèle.
  HISTORY_MESSAGES: 6,
  RETENTION_DAYS: 90,
  CONVERSATIONS_LIST_MAX: 30,
  DAILY_QUESTIONS_PER_USER: positive(process.env.ASSISTANT_DAILY_LIMIT, 40),
  // Appels Gemini par jour, tous comptes confondus ; à 80 %, seules les questions rapides restent.
  GLOBAL_DAILY_CALLS: positive(process.env.ASSISTANT_GLOBAL_DAILY_CALLS, 400),
  GLOBAL_RESERVE_RATIO: 0.8,
  BRAIN_TIMEOUT_MS: 30000,
  // Réveil d'un service gratuit de Render : jusqu'à une minute.
  STATUS_TIMEOUT_MS: 70000,
});

const MESSAGE_STATUSES = Object.freeze(['ok', 'refus', 'precision', 'erreur', 'degrade']);
const REFUSAL_REASONS = Object.freeze(['hors_sujet', 'ecriture', 'hors_perimetre', 'non_disponible', 'droit']);
// Cause d'une réponse en erreur (reponse, indisponible, non_configure) ou dégradée (quota, reserve).
const FAILURE_REASONS = Object.freeze(['reponse', 'indisponible', 'non_configure', 'quota', 'reserve']);
// Colonne assistant_messages.reason : motif d'un refus ou cause d'une panne.
const MESSAGE_REASONS = Object.freeze([...REFUSAL_REASONS, ...FAILURE_REASONS]);

module.exports = { ASSISTANT, MESSAGE_STATUSES, REFUSAL_REASONS, FAILURE_REASONS, MESSAGE_REASONS };
