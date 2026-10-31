import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as assistantService from '../services/assistantService';

export const ASSISTANT_STATUS_KEY = ['assistant', 'status'];
export const ASSISTANT_CONVERSATIONS_KEY = ['assistant', 'conversations'];

// Au-delà de ce délai sans réponse de l'état, le service se réveille (hébergement gratuit : jusqu'à une minute).
const WAKING_DELAY_MS = 3000;
// Aucune de ces actions n'écrit de donnée métier : le tableau de bord et les alertes ne sont pas rechargés.
const READ_ONLY = { readOnly: true };

/**
 * État de connexion affiché en tête du panneau.
 * @returns {'checking'|'waking'|'online'|'limited'|'offline'|'unconfigured'}
 */
export function connectionOf({ status, waking }) {
  if (status.data) {
    const { brain, quota } = status.data;
    if (brain === 'non_configure') return 'unconfigured';
    if (brain !== 'ok') return 'offline';
    return quota.remaining === 0 || quota.reserve_reached ? 'limited' : 'online';
  }
  if (status.isError) return 'offline';
  return waking ? 'waking' : 'checking';
}

let localId = 0;
const nextLocalId = () => {
  localId += 1;
  return `local-${localId}`;
};

/**
 * Conversation en cours avec l'assistant, questions rapides et historique du compte. Les messages affichés sont
 * ceux que renvoie le serveur (déjà rendus dans la langue du compte), plus la question en attente et les erreurs.
 * @param {{ open: boolean, historyOpen: boolean }} options
 */
export function useAssistant({ open, historyOpen }) {
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [waking, setWaking] = useState(false);
  const conversationRef = useRef(null);
  useEffect(() => {
    conversationRef.current = conversationId;
  }, [conversationId]);

  const status = useQuery({ queryKey: ASSISTANT_STATUS_KEY, queryFn: assistantService.getAssistantStatus, enabled: open, staleTime: 60000, retry: false });
  const conversations = useQuery({ queryKey: ASSISTANT_CONVERSATIONS_KEY, queryFn: assistantService.getConversations, enabled: open && historyOpen });

  useEffect(() => {
    if (!status.isFetching || status.data) {
      setWaking(false);
      return undefined;
    }
    const timer = setTimeout(() => setWaking(true), WAKING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [status.isFetching, status.data]);

  const askMutation = useMutation({ mutationFn: assistantService.askAssistant, meta: READ_ONLY });
  const quickMutation = useMutation({ mutationFn: assistantService.askQuickQuestion, meta: READ_ONLY });
  const deleteMutation = useMutation({ mutationFn: assistantService.deleteConversation, meta: READ_ONLY });
  const deleteAllMutation = useMutation({ mutationFn: assistantService.deleteAllConversations, meta: READ_ONLY });

  const append = useCallback((...items) => setMessages((current) => [...current, ...items]), []);
  const { mutateAsync: askAsync } = askMutation;
  const { mutateAsync: quickAsync } = quickMutation;
  const { mutateAsync: deleteAsync } = deleteMutation;
  const { mutateAsync: deleteAllAsync } = deleteAllMutation;

  const send = useCallback(
    async (question) => {
      append({ id: nextLocalId(), role: 'user', text: question });
      try {
        const data = await askAsync({ question, conversationId: conversationRef.current });
        setConversationId(data.conversation.id);
        append(data.message);
        queryClient.setQueryData(ASSISTANT_STATUS_KEY, (current) => (current ? { ...current, quota: { ...current.quota, ...data.quota } } : current));
        queryClient.invalidateQueries({ queryKey: ASSISTANT_CONVERSATIONS_KEY });
        // Panne ou quota signalés par la réponse : l'état de connexion est relu.
        if (data.message.status === 'erreur' || data.message.status === 'degrade') queryClient.invalidateQueries({ queryKey: ASSISTANT_STATUS_KEY });
      } catch (err) {
        append({ id: nextLocalId(), role: 'error', text: err.message, retry: question });
      }
    },
    [append, askAsync, queryClient]
  );

  const ask = useCallback(
    async ({ key, label }) => {
      append({ id: nextLocalId(), role: 'user', text: label });
      try {
        const answer = await quickAsync(key);
        append({ id: nextLocalId(), role: 'assistant', status: 'ok', quick: true, parts: [{ type: 'text', text: answer.text }], sources: answer.sources, data_as_of: answer.data_as_of, candidates: [] });
      } catch (err) {
        append({ id: nextLocalId(), role: 'error', text: err.message });
      }
    },
    [append, quickAsync]
  );

  const openConversation = useCallback(
    async (id) => {
      const data = await queryClient.fetchQuery({ queryKey: ['assistant', 'conversation', String(id)], queryFn: () => assistantService.getConversation(id), staleTime: 0 });
      setConversationId(data.conversation.id);
      setMessages(data.messages);
    },
    [queryClient]
  );

  const startNew = useCallback(() => {
    setConversationId(null);
    setMessages([]);
  }, []);

  const removeConversation = useCallback(
    async (id) => {
      await deleteAsync(id);
      if (conversationRef.current === id) startNew();
      queryClient.invalidateQueries({ queryKey: ASSISTANT_CONVERSATIONS_KEY });
    },
    [deleteAsync, queryClient, startNew]
  );

  const removeAll = useCallback(async () => {
    await deleteAllAsync();
    startNew();
    queryClient.invalidateQueries({ queryKey: ASSISTANT_CONVERSATIONS_KEY });
  }, [deleteAllAsync, queryClient, startNew]);

  return {
    connection: connectionOf({ status, waking }),
    status: status.data,
    retryStatus: () => status.refetch(),
    messages,
    conversationId,
    pending: askMutation.isPending || quickMutation.isPending,
    send,
    ask,
    startNew,
    conversations,
    openConversation,
    removeConversation,
    removeAll,
    deleting: deleteMutation.isPending || deleteAllMutation.isPending,
  };
}
