// Client du service ChatBrain (FastAPI) : seul détenteur de la clé Gemini, sans état, appelé uniquement par
// Express avec un secret partagé. Il reçoit la conversation à jetons et les fonctions permises, et renvoie les
// appels de fonction choisis par le modèle. Il n'a ni jeton utilisateur ni accès à la base.

const env = require('../../config/env');
const { ASSISTANT } = require('../../constants/assistant');

class BrainError extends Error {
  /** @param {'quota' | 'indisponible' | 'non_configure'} code */
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

const configured = () => Boolean(env.assistantBrainUrl && env.assistantSecret);
const headers = () => ({ 'content-type': 'application/json', 'x-assistant-secret': env.assistantSecret });

/**
 * Une étape : le modèle choisit une ou plusieurs fonctions.
 * @param {{ lang: string, tools: object[], history: object[], turn: object[] }} payload
 * @returns {Promise<{ calls: { name: string, args: object }[], provider_turn: unknown }>}
 */
async function step(payload) {
  if (!configured()) throw new BrainError('non_configure');
  let response;
  try {
    response = await fetch(`${env.assistantBrainUrl}/chat/step`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(ASSISTANT.BRAIN_TIMEOUT_MS),
    });
  } catch (err) {
    throw new BrainError('indisponible', err.message);
  }
  const body = await response.json().catch(() => null);
  if (response.status === 429) throw new BrainError('quota');
  if (!response.ok) throw new BrainError('indisponible', `ChatBrain : ${response.status}`);
  if (!body || !Array.isArray(body.calls)) throw new BrainError('indisponible', 'Réponse de ChatBrain invalide.');
  return { calls: body.calls, provider_turn: body.provider_turn };
}

/** État du service (le premier appel réveille l'hébergement gratuit : jusqu'à une minute). */
async function health() {
  if (!configured()) return 'non_configure';
  try {
    const response = await fetch(`${env.assistantBrainUrl}/chat/health`, {
      headers: headers(),
      signal: AbortSignal.timeout(ASSISTANT.STATUS_TIMEOUT_MS),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return 'indisponible';
    return body.status === 'ok' ? 'ok' : 'non_configure';
  } catch {
    return 'indisponible';
  }
}

module.exports = { step, health, BrainError };
