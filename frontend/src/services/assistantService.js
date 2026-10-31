import api from './api';
import { unwrapResponse } from './apiUtils';

// Assistant de consultation (lecture seule). Le serveur fait tout : droits, mise en jetons, appel au modèle,
// contrôle et rendu des réponses. L'interface n'affiche que ce qu'il renvoie.

// Réveil possible de l'hébergement gratuit (jusqu'à une minute) : délai d'attente plus long que d'habitude.
const SLOW_TIMEOUT_MS = 90000;

/** État : service de l'assistant (ok, indisponible, non_configure), quota du jour, questions rapides. */
export function getAssistantStatus() {
  return unwrapResponse(api.get('/assistant/status', { timeout: SLOW_TIMEOUT_MS }));
}

/** Question, dans une conversation existante du compte (`conversationId`) ou une nouvelle. */
export function askAssistant({ question, conversationId }) {
  const body = conversationId ? { question, conversation_id: conversationId } : { question };
  return unwrapResponse(api.post('/assistant/messages', body, { timeout: SLOW_TIMEOUT_MS }));
}

/** Question rapide, sans le modèle (réponse non enregistrée). */
export function askQuickQuestion(key) {
  return unwrapResponse(api.post('/assistant/quick', { key }));
}

export function getConversations() {
  return unwrapResponse(api.get('/assistant/conversations'));
}

export function getConversation(id) {
  return unwrapResponse(api.get(`/assistant/conversations/${id}`));
}

export function deleteConversation(id) {
  return unwrapResponse(api.delete(`/assistant/conversations/${id}`));
}

export function deleteAllConversations() {
  return unwrapResponse(api.delete('/assistant/conversations'));
}
