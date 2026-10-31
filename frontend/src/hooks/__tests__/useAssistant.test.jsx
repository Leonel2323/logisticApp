import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connectionOf, useAssistant } from '../useAssistant';

const assistantService = vi.hoisted(() => ({
  getAssistantStatus: vi.fn(),
  askAssistant: vi.fn(),
  askQuickQuestion: vi.fn(),
  getConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
  deleteAllConversations: vi.fn(),
}));

vi.mock('../../services/assistantService', () => assistantService);

const QUOTA = { used: 1, limit: 40, remaining: 39, reserve_reached: false };
const STATUS = { brain: 'ok', quota: QUOTA, quick: [{ key: 'alertes' }] };

function setup(options = { open: true, historyOpen: false }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook((props) => useAssistant(props), { wrapper, initialProps: options });
  return { result, rerender, invalidate, queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  assistantService.getAssistantStatus.mockResolvedValue(STATUS);
});

describe('connectionOf', () => {
  const state = (data, extra = {}) => ({ status: { data, isError: false, ...extra }, waking: false });

  it('reads the ChatBrain state and the quota', () => {
    expect(connectionOf(state(STATUS))).toBe('online');
    expect(connectionOf(state({ ...STATUS, brain: 'non_configure' }))).toBe('unconfigured');
    expect(connectionOf(state({ ...STATUS, brain: 'indisponible' }))).toBe('offline');
    expect(connectionOf(state({ ...STATUS, quota: { ...QUOTA, remaining: 0 } }))).toBe('limited');
    expect(connectionOf(state({ ...STATUS, quota: { ...QUOTA, reserve_reached: true } }))).toBe('limited');
  });

  it('is checking, then waking while the status is slow, offline on error', () => {
    expect(connectionOf({ status: { data: undefined, isError: false }, waking: false })).toBe('checking');
    expect(connectionOf({ status: { data: undefined, isError: false }, waking: true })).toBe('waking');
    expect(connectionOf({ status: { data: undefined, isError: true }, waking: false })).toBe('offline');
  });
});

describe('useAssistant', () => {
  it('does not call the server while the panel is closed', () => {
    setup({ open: false, historyOpen: false });
    expect(assistantService.getAssistantStatus).not.toHaveBeenCalled();
    expect(assistantService.getConversations).not.toHaveBeenCalled();
  });

  it('loads the status when the panel opens', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.connection).toBe('online'));
    expect(result.current.status.quick).toEqual([{ key: 'alertes' }]);
  });

  it('sends a question, keeps the conversation and updates the quota', async () => {
    const answer = { id: 11, role: 'assistant', status: 'ok', parts: [{ type: 'text', text: 'Réponse' }], sources: [], candidates: [] };
    assistantService.askAssistant.mockResolvedValue({ conversation: { id: 5, title: 'Q' }, message: answer, quota: { remaining: 38, used: 2 } });
    const { result, invalidate } = setup();
    await waitFor(() => expect(result.current.connection).toBe('online'));

    await act(() => result.current.send('Combien de bookings ?'));

    expect(assistantService.askAssistant.mock.calls[0][0]).toEqual({ question: 'Combien de bookings ?', conversationId: null });
    expect(result.current.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(result.current.conversationId).toBe(5);
    expect(result.current.status.quota.remaining).toBe(38);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['assistant', 'conversations'] });

    await act(() => result.current.send('Et hier ?'));
    expect(assistantService.askAssistant.mock.calls[1][0]).toEqual({ question: 'Et hier ?', conversationId: 5 });
  });

  it('shows a send failure with a retry of the same question', async () => {
    assistantService.askAssistant.mockRejectedValue(new Error('Impossible de joindre le serveur.'));
    const { result } = setup();

    await act(() => result.current.send('Combien ?'));

    expect(result.current.messages[1]).toMatchObject({ role: 'error', text: 'Impossible de joindre le serveur.', retry: 'Combien ?' });
  });

  it('re-reads the status when an answer reports a failure', async () => {
    const answer = { id: 12, role: 'assistant', status: 'erreur', parts: [], sources: [], candidates: [] };
    assistantService.askAssistant.mockResolvedValue({ conversation: { id: 5, title: 'Q' }, message: answer, quota: {} });
    const { result, invalidate } = setup();

    await act(() => result.current.send('Combien ?'));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['assistant', 'status'] });
  });

  it('answers a quick question without saving it in a conversation', async () => {
    assistantService.askQuickQuestion.mockResolvedValue({ key: 'alertes', text: '2 alertes.', sources: [{ key: 'screen', href: '/notifications' }], data_as_of: '2026-10-31T10:00:00Z' });
    const { result } = setup();

    await act(() => result.current.ask({ key: 'alertes', label: 'Alertes du jour' }));

    expect(result.current.messages[1]).toMatchObject({ role: 'assistant', quick: true, parts: [{ type: 'text', text: '2 alertes.' }] });
    expect(result.current.conversationId).toBeNull();
  });

  it('opens a saved conversation, then starts a new one', async () => {
    assistantService.getConversation.mockResolvedValue({ conversation: { id: 9, title: 'Ancienne' }, messages: [{ id: 1, role: 'user', text: 'Q' }] });
    const { result } = setup();

    await act(() => result.current.openConversation(9));
    expect(result.current.conversationId).toBe(9);
    expect(result.current.messages).toHaveLength(1);

    act(() => result.current.startNew());
    expect(result.current.conversationId).toBeNull();
    expect(result.current.messages).toEqual([]);
  });

  it('deleting the open conversation clears it', async () => {
    assistantService.getConversation.mockResolvedValue({ conversation: { id: 9, title: 'Ancienne' }, messages: [{ id: 1, role: 'user', text: 'Q' }] });
    assistantService.deleteConversation.mockResolvedValue(null);
    const { result } = setup();
    await act(() => result.current.openConversation(9));

    await act(() => result.current.removeConversation(9));

    expect(assistantService.deleteConversation.mock.calls[0][0]).toBe(9);
    expect(result.current.messages).toEqual([]);
  });

  it('loads the history only when it is shown', async () => {
    assistantService.getConversations.mockResolvedValue([]);
    const { rerender } = setup();
    expect(assistantService.getConversations).not.toHaveBeenCalled();

    rerender({ open: true, historyOpen: true });

    await waitFor(() => expect(assistantService.getConversations).toHaveBeenCalled());
  });
});
