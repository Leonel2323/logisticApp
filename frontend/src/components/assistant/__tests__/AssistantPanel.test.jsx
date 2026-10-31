import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssistantPanel, { withCandidate } from '../AssistantPanel';

const assistantService = vi.hoisted(() => ({
  getAssistantStatus: vi.fn(),
  askAssistant: vi.fn(),
  askQuickQuestion: vi.fn(),
  getConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
  deleteAllConversations: vi.fn(),
}));

vi.mock('../../../services/assistantService', () => assistantService);

const QUOTA = { used: 2, limit: 40, remaining: 38, reserve_reached: false };
const STATUS = { brain: 'ok', quota: QUOTA, quick: [{ key: 'alertes' }, { key: 'retards' }] };
const answer = (extra = {}) => ({
  id: 21,
  role: 'assistant',
  status: 'ok',
  parts: [
    { type: 'text', text: 'Il y a ' },
    { type: 'value', text: '3' },
    { type: 'text', text: ' bookings en retard pour ' },
    { type: 'value', text: 'PULLMAN SARL', href: '/clients/4' },
    { type: 'text', text: '.' },
  ],
  candidates: [],
  sources: [{ key: 'bookings', href: '/bookings?status=retard' }],
  data_as_of: '2026-10-31T12:24:00Z',
  ...extra,
});

function renderPanel({ open = true, onClose = vi.fn() } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AssistantPanel open={open} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { ...utils, onClose };
}

const dialog = () => screen.getByRole('dialog', { name: 'Assistant FORTRANS' });
const composer = () => screen.getByRole('textbox', { name: 'Votre question' });
const sendButton = () => screen.getByRole('button', { name: 'Envoyer la question' });

beforeEach(() => {
  vi.clearAllMocks();
  assistantService.getAssistantStatus.mockResolvedValue(STATUS);
});

describe('withCandidate', () => {
  it('replaces the ambiguous fragment, whatever its case', () => {
    expect(withCandidate('Que doit pullman ce mois ?', 'PULLMAN', 'PULLMAN LOGISTICS SARL')).toBe('Que doit PULLMAN LOGISTICS SARL ce mois ?');
    expect(withCandidate('Question', 'absent', 'X')).toBe('Question');
  });
});

describe('AssistantPanel', () => {
  it('renders nothing while closed', () => {
    renderPanel({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(assistantService.getAssistantStatus).not.toHaveBeenCalled();
  });

  it('is a labelled dialog that shows the connection state and the quota', async () => {
    renderPanel();

    expect(dialog()).toHaveAttribute('aria-modal', 'true');
    expect(await screen.findByText('Connecté')).toBeInTheDocument();
    expect(screen.getByText('38 questions restantes aujourd’hui')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('État de l’assistant : Connecté');
    expect(composer()).toHaveFocus();
  });

  it('offers examples and quick questions when the conversation is empty', async () => {
    renderPanel();

    expect(await screen.findByRole('button', { name: 'Combien de bookings sont en retard ?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alertes du jour' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bookings en retard' })).toBeInTheDocument();
  });

  it('sends with Enter and shows the answer with its values, sources and time', async () => {
    const user = userEvent.setup();
    assistantService.askAssistant.mockResolvedValue({ conversation: { id: 5, title: 'Retards' }, message: answer(), quota: { remaining: 37, used: 3 } });
    renderPanel();
    await screen.findByText('Connecté');

    await user.type(composer(), 'Combien de bookings en retard ?{Enter}');

    const log = await screen.findByRole('log');
    expect(within(log).getByText('Combien de bookings en retard ?')).toBeInTheDocument();
    expect(await within(log).findByRole('link', { name: 'PULLMAN SARL' })).toHaveAttribute('href', '/clients/4');
    expect(within(log).getByRole('link', { name: /Bookings/ })).toHaveAttribute('href', '/bookings?status=retard');
    expect(within(log).getByText(/Données consultées le 31\/10\/2026/)).toBeInTheDocument();
    expect(composer()).toHaveValue('');
    expect(screen.getByText('37 questions restantes aujourd’hui')).toBeInTheDocument();
  });

  it('Shift + Enter adds a line instead of sending', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('Connecté');

    await user.type(composer(), 'Ligne 1{Shift>}{Enter}{/Shift}Ligne 2');

    expect(composer()).toHaveValue('Ligne 1\nLigne 2');
    expect(assistantService.askAssistant).not.toHaveBeenCalled();
  });

  it('keeps the send button disabled for an empty question', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('Connecté');

    expect(sendButton()).toBeDisabled();
    await user.type(composer(), '   ');
    expect(sendButton()).toBeDisabled();
  });

  it('shows the character counter near the limit', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('Connecté');

    await user.click(composer());
    await user.paste('a'.repeat(410));

    expect(screen.getByText('410 / 500 caractères')).toBeInTheDocument();
  });

  it('re-sends the question with the chosen client when a clarification is asked', async () => {
    const user = userEvent.setup();
    const clarification = answer({
      id: 22,
      status: 'precision',
      parts: [{ type: 'text', text: 'Plusieurs clients correspondent à « pullman ».' }],
      candidates: [
        { label: 'PULLMAN SARL', fragment: 'pullman', href: '/clients/4' },
        { label: 'PULLMAN LOGISTICS', fragment: 'pullman', href: '/clients/8' },
      ],
      sources: [],
    });
    assistantService.askAssistant
      .mockResolvedValueOnce({ conversation: { id: 5, title: 'Q' }, message: clarification, quota: {} })
      .mockResolvedValueOnce({ conversation: { id: 5, title: 'Q' }, message: answer({ id: 23 }), quota: {} });
    renderPanel();
    await screen.findByText('Connecté');

    await user.type(composer(), 'Que doit pullman ?{Enter}');
    expect(await screen.findByText('Précision demandée')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'PULLMAN LOGISTICS' }));

    await waitFor(() => expect(assistantService.askAssistant).toHaveBeenCalledTimes(2));
    expect(assistantService.askAssistant.mock.calls[1][0]).toEqual({ question: 'Que doit PULLMAN LOGISTICS ?', conversationId: 5 });
  });

  it('shows a send failure with a retry button', async () => {
    const user = userEvent.setup();
    assistantService.askAssistant.mockRejectedValueOnce(new Error('Impossible de joindre le serveur.'));
    assistantService.askAssistant.mockResolvedValueOnce({ conversation: { id: 5, title: 'Q' }, message: answer(), quota: {} });
    renderPanel();
    await screen.findByText('Connecté');

    await user.type(composer(), 'Combien ?{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Impossible de joindre le serveur.');
    await user.click(within(alert).getByRole('button', { name: 'Réessayer' }));

    await waitFor(() => expect(assistantService.askAssistant).toHaveBeenCalledTimes(2));
    expect(assistantService.askAssistant.mock.calls[1][0].question).toBe('Combien ?');
  });

  it('answers a quick question without the model', async () => {
    const user = userEvent.setup();
    assistantService.askQuickQuestion.mockResolvedValue({ key: 'alertes', text: '2 alertes à traiter.', sources: [{ key: 'screen', href: '/notifications' }], data_as_of: '2026-10-31T12:00:00Z' });
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Alertes du jour' }));

    expect(await screen.findByText('2 alertes à traiter.')).toBeInTheDocument();
    expect(screen.getByText('Réponse rapide')).toBeInTheDocument();
    expect(assistantService.askQuickQuestion.mock.calls[0][0]).toBe('alertes');
    expect(assistantService.askAssistant).not.toHaveBeenCalled();
  });

  it('when the assistant is not configured, only quick questions remain', async () => {
    assistantService.getAssistantStatus.mockResolvedValue({ ...STATUS, brain: 'non_configure' });
    renderPanel();

    expect(await screen.findByText('Non configuré')).toBeInTheDocument();
    expect(screen.getByText(/n’est pas encore configuré/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Combien de bookings sont en retard ?' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alertes du jour' })).toBeEnabled();
    expect(sendButton()).toBeDisabled();
  });

  it('when the assistant is unavailable, the connection can be retried', async () => {
    const user = userEvent.setup();
    assistantService.getAssistantStatus.mockResolvedValueOnce({ ...STATUS, brain: 'indisponible' }).mockResolvedValueOnce(STATUS);
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Réessayer la connexion' }));

    expect(await screen.findByText('Connecté')).toBeInTheDocument();
  });

  it('closes with Escape, the close button and the backdrop', async () => {
    const user = userEvent.setup();
    const { onClose } = renderPanel();

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Fermer l’assistant' }));
    await user.click(screen.getByTestId('assistant-backdrop'));

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('keeps the keyboard focus inside the panel', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText('Connecté');

    screen.getByRole('button', { name: 'Historique des conversations' }).focus();
    await user.tab({ shift: true });

    expect(dialog()).toContainElement(document.activeElement);
  });

  it('lists the history, opens a conversation and deletes one after confirmation', async () => {
    const user = userEvent.setup();
    assistantService.getConversations.mockResolvedValue([
      { id: 9, title: 'Retards du mois', created_at: '2026-10-30T08:00:00Z', last_message_at: '2026-10-30T08:05:00Z' },
    ]);
    assistantService.getConversation.mockResolvedValue({ conversation: { id: 9, title: 'Retards du mois' }, messages: [{ id: 1, role: 'user', text: 'Ancienne question' }] });
    assistantService.deleteConversation.mockResolvedValue(null);
    renderPanel();

    await user.click(screen.getByRole('button', { name: 'Historique des conversations' }));
    expect(await screen.findByText('Retards du mois')).toBeInTheDocument();
    expect(screen.getByText(/Conservé 90 jours/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Supprimer « Retards du mois »' }));
    const confirm = screen.getByRole('dialog', { name: 'Supprimer cette conversation ?' });
    expect(within(confirm).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await user.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(assistantService.deleteConversation).toHaveBeenCalled());
    expect(assistantService.deleteConversation.mock.calls[0][0]).toBe(9);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Supprimer cette conversation ?' })).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Ouvrir « Retards du mois »' }));
    expect(await screen.findByText('Ancienne question')).toBeInTheDocument();
    expect(composer()).toBeInTheDocument();
  });

  it('says so when a deletion fails', async () => {
    const user = userEvent.setup();
    assistantService.getConversations.mockResolvedValue([{ id: 9, title: 'Retards', created_at: '2026-10-30T08:00:00Z', last_message_at: '2026-10-30T08:05:00Z' }]);
    assistantService.deleteAllConversations.mockRejectedValue(new Error('x'));
    renderPanel();

    await user.click(screen.getByRole('button', { name: 'Historique des conversations' }));
    await user.click(await screen.findByRole('button', { name: 'Tout effacer' }));
    const confirm = screen.getByRole('dialog', { name: 'Effacer tout l’historique ?' });
    await user.click(within(confirm).getByRole('button', { name: 'Supprimer' }));

    expect(await within(confirm).findByRole('alert')).toHaveTextContent('La suppression n’a pas abouti.');
  });

  it('a link in an answer closes the panel', async () => {
    const user = userEvent.setup();
    assistantService.askAssistant.mockResolvedValue({ conversation: { id: 5, title: 'Q' }, message: answer(), quota: {} });
    const { onClose } = renderPanel();
    await screen.findByText('Connecté');

    await user.type(composer(), 'Combien ?{Enter}');
    await user.click(await screen.findByRole('link', { name: 'PULLMAN SARL' }));

    expect(onClose).toHaveBeenCalled();
  });
});
