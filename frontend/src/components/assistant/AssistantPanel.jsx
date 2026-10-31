import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../ConfirmDialog';
import { ArrowLeftIcon, AssistantIcon, ClockIcon, PlusIcon, RefreshIcon, SendIcon, TrashIcon, XIcon } from '../icons';
import { useAssistant } from '../../hooks/useAssistant';
import { formatDateTime } from '../../utils/date';
import AssistantMessage from './AssistantMessage';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const ICON_BUTTON = `inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
const CHIP = `inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-white px-3 text-left text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-200 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;

export const QUESTION_MAX = 500;
const COUNTER_FROM = 400;
const EXAMPLES = ['example1', 'example2', 'example3', 'example4'];

// Pastille d'état : point coloré + libellé (la couleur n'est jamais le seul indice).
const CONNECTION_STYLE = {
  checking: { pill: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400 motion-safe:animate-pulse' },
  waking: { pill: 'bg-amber-50 text-amber-900', dot: 'bg-amber-500 motion-safe:animate-pulse' },
  online: { pill: 'bg-emerald-50 text-emerald-800', dot: 'bg-emerald-500' },
  limited: { pill: 'bg-amber-50 text-amber-900', dot: 'bg-amber-500' },
  offline: { pill: 'bg-red-50 text-red-800', dot: 'bg-red-500' },
  unconfigured: { pill: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
};
const HINTS = { limited: 'limitedHint', offline: 'offlineHint', unconfigured: 'unconfiguredHint' };

/** Remplace, sans tenir compte de la casse, le fragment ambigu de la question par le client choisi. */
export function withCandidate(question, fragment, label) {
  const index = question.toLocaleLowerCase('fr').indexOf(fragment.toLocaleLowerCase('fr'));
  if (index < 0) return question;
  return `${question.slice(0, index)}${label}${question.slice(index + fragment.length)}`;
}

function ConnectionPill({ connection }) {
  const { t } = useTranslation('assistant');
  const style = CONNECTION_STYLE[connection];
  const label = t(`connection.${connection}`);
  return (
    <>
      <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.pill}`}>
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
        <span className="truncate">{label}</span>
      </span>
      <span role="status" className="sr-only">
        {t('connectionAnnounce', { state: label })}
      </span>
    </>
  );
}

function EmptyState({ connection, quick, pending, onExample, onQuick }) {
  const { t } = useTranslation('assistant');
  const online = connection === 'online';
  return (
    <div className="flex flex-col gap-6 py-2">
      <div className="text-center">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
          <AssistantIcon className="h-6 w-6" />
        </span>
        <h3 className="mt-3 text-base font-semibold text-slate-900">{t('empty.title')}</h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">{t('empty.text')}</p>
      </div>
      {online && (
        <section aria-labelledby="assistant-examples">
          <h4 id="assistant-examples" className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            {t('empty.examples')}
          </h4>
          <ul className="flex flex-col gap-2">
            {EXAMPLES.map((key) => (
              <li key={key}>
                <button type="button" disabled={pending} onClick={() => onExample(t(key))} className={`${CHIP} w-full py-2 font-normal`}>
                  {t(key)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <QuickQuestions quick={quick} pending={pending} onQuick={onQuick} />
    </div>
  );
}

function QuickQuestions({ quick, pending, onQuick }) {
  const { t } = useTranslation('assistant');
  if (!quick?.length) return null;
  return (
    <section aria-labelledby="assistant-quick">
      <h4 id="assistant-quick" className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
        {t('quickTitle')}
      </h4>
      <ul className="flex flex-wrap gap-2">
        {quick.map(({ key }) => (
          <li key={key}>
            <button type="button" disabled={pending} onClick={() => onQuick({ key, label: t(`quick.${key}`) })} className={CHIP}>
              {t(`quick.${key}`)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HistoryView({ conversations, currentId, disabled, onOpen, onDelete, onDeleteAll }) {
  const { t } = useTranslation('assistant');
  const list = conversations.data || [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{t('history.title')}</h3>
        {list.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={onDeleteAll}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
          >
            <TrashIcon className="h-4 w-4" />
            {t('history.deleteAll')}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-600">{t('history.retention')}</p>
      {conversations.isLoading && (
        <p role="status" className="py-6 text-center text-sm text-slate-600">
          {t('history.loading')}
        </p>
      )}
      {conversations.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-inset ring-red-200">
          {t('history.error')}
        </p>
      )}
      {conversations.isSuccess && list.length === 0 && <p className="py-6 text-center text-sm text-slate-600">{t('history.empty')}</p>}
      {list.length > 0 && (
        <ul className="flex flex-col gap-2">
          {list.map((conversation) => {
            const current = conversation.id === currentId;
            return (
              <li key={conversation.id} className={`flex items-center gap-1 rounded-xl bg-white ring-1 ring-inset ${current ? 'ring-slate-400' : 'ring-slate-200'}`}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOpen(conversation)}
                  aria-label={t('history.openOne', { title: conversation.title })}
                  className={`flex min-h-14 min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-xl px-3 py-2 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{conversation.title}</span>
                    {current && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{t('history.current')}</span>}
                  </span>
                  <span className="text-xs text-slate-600">{t('history.lastMessage', { date: formatDateTime(conversation.last_message_at) })}</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onDelete(conversation)}
                  aria-label={t('history.delete', { title: conversation.title })}
                  className={`${ICON_BUTTON} mr-1 hover:bg-red-50 hover:text-red-700`}
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Panneau latéral de l'assistant de consultation : état de la connexion, conversation, questions rapides,
 * historique du compte. Reste monté une fois ouvert (la conversation survit à la fermeture du panneau).
 * Dialogue modal : piège du focus, Échap pour fermer, focus rendu au bouton d'ouverture.
 *
 * @param {{ open: boolean, onClose: () => void }} props
 */
export default function AssistantPanel({ open, onClose }) {
  const { t } = useTranslation('assistant');
  const ids = useId();
  const titleId = `${ids}-titre`;
  const hintId = `${ids}-aide`;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [confirmError, setConfirmError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);
  const openerRef = useRef(null);
  const assistant = useAssistant({ open, historyOpen });
  const { connection, messages, pending } = assistant;
  const online = connection === 'online';

  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = document.activeElement;
    (inputRef.current ?? panelRef.current?.querySelector(FOCUSABLE))?.focus();
    return () => {
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open]);

  // Nouveau message : la conversation défile jusqu'au dernier (sans animation si l'utilisateur la refuse).
  useEffect(() => {
    if (!open || historyOpen) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    endRef.current?.scrollIntoView?.({ block: 'end', behavior: reduced ? 'auto' : 'smooth' });
  }, [messages.length, pending, open, historyOpen]);

  if (!open) return null;

  const trimmed = draft.trim();
  const canSend = online && !pending && trimmed.length > 0 && trimmed.length <= QUESTION_MAX;

  function submit(question) {
    const text = question.trim();
    if (!text || !online || pending) return;
    setDraft('');
    assistant.send(text);
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (canSend) submit(draft);
  }

  function handleComposerKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) submit(draft);
  }

  function handlePanelKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...panelRef.current.querySelectorAll(FOCUSABLE)];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function pickCandidate(message, candidate) {
    const index = messages.indexOf(message);
    const question = messages
      .slice(0, index)
      .reverse()
      .find((item) => item.role === 'user');
    if (question) submit(withCandidate(question.text, candidate.fragment, candidate.label));
  }

  async function openConversation(conversation) {
    setHistoryError('');
    try {
      await assistant.openConversation(conversation.id);
      setHistoryOpen(false);
    } catch {
      setHistoryError(t('history.openFailed'));
    }
  }

  function startNew() {
    assistant.startNew();
    setHistoryOpen(false);
    inputRef.current?.focus();
  }

  async function confirmDelete() {
    setConfirmError('');
    try {
      if (confirm.all) await assistant.removeAll();
      else await assistant.removeConversation(confirm.conversation.id);
      setConfirm(null);
    } catch {
      setConfirmError(t('history.deleteFailed'));
    }
  }

  const quota = assistant.status?.quota;
  const hint = HINTS[connection];

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end">
        <div
          data-testid="assistant-backdrop"
          aria-hidden="true"
          onClick={onClose}
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
        />
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={handlePanelKeyDown}
          className="relative flex h-dvh w-full flex-col bg-slate-50 shadow-2xl ring-1 ring-slate-900/5 transition duration-200 ease-out starting:translate-x-4 starting:opacity-0 motion-reduce:transition-none sm:max-w-md lg:max-w-lg"
        >
          <header className="border-b border-slate-200 bg-white px-4 pb-3 pt-3 sm:px-5">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                <AssistantIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="truncate text-base font-semibold text-slate-900">
                  {t('title')}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <ConnectionPill connection={connection} />
                  {quota && connection !== 'unconfigured' && (
                    <span aria-live="polite" className="text-xs tabular-nums text-slate-600">
                      {t('quota', { count: quota.remaining })}
                    </span>
                  )}
                </div>
              </div>
              <div className="-mr-2 flex shrink-0 items-center">
                <button
                  type="button"
                  aria-label={historyOpen ? t('history.back') : t('history.open')}
                  aria-pressed={historyOpen}
                  onClick={() => {
                    setHistoryError('');
                    setHistoryOpen((current) => !current);
                  }}
                  className={ICON_BUTTON}
                >
                  {historyOpen ? <ArrowLeftIcon className="h-5 w-5" /> : <ClockIcon className="h-5 w-5" />}
                </button>
                <button type="button" aria-label={t('newConversation')} disabled={pending} onClick={startNew} className={ICON_BUTTON}>
                  <PlusIcon className="h-5 w-5" />
                </button>
                <button type="button" aria-label={t('close')} onClick={onClose} className={ICON_BUTTON}>
                  <XIcon className="h-5 w-5" />
                </button>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              <span className="font-medium text-slate-700">{t('subtitle')}.</span> {t('privacy')}
            </p>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            {historyOpen ? (
              <>
                {historyError && (
                  <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-inset ring-red-200">
                    {historyError}
                  </p>
                )}
                <HistoryView
                  conversations={assistant.conversations}
                  currentId={assistant.conversationId}
                  disabled={assistant.deleting || pending}
                  onOpen={openConversation}
                  onDelete={(conversation) => {
                    setConfirmError('');
                    setConfirm({ conversation });
                  }}
                  onDeleteAll={() => {
                    setConfirmError('');
                    setConfirm({ all: true });
                  }}
                />
              </>
            ) : (
              <div className="flex flex-col gap-4">
                {hint && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-inset ring-slate-200">
                    <p className="min-w-0 flex-1">{t(hint)}</p>
                    {connection === 'offline' && (
                      <button
                        type="button"
                        onClick={assistant.retryStatus}
                        className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 ${FOCUS_RING}`}
                      >
                        <RefreshIcon className="h-4 w-4" />
                        {t('retryConnection')}
                      </button>
                    )}
                  </div>
                )}
                {messages.length === 0 ? (
                  <EmptyState connection={connection} quick={assistant.status?.quick} pending={pending} onExample={submit} onQuick={assistant.ask} />
                ) : (
                  <>
                    <ol role="log" aria-live="polite" aria-label={t('title')} className="flex flex-col gap-4">
                      {messages.map((message) => (
                        <AssistantMessage
                          key={message.id}
                          message={message}
                          disabled={pending || !online}
                          onNavigate={onClose}
                          onPickCandidate={pickCandidate}
                          onRetry={submit}
                        />
                      ))}
                    </ol>
                    {!online && <QuickQuestions quick={assistant.status?.quick} pending={pending} onQuick={assistant.ask} />}
                  </>
                )}
                {pending && (
                  <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
                    <span aria-hidden="true" className="flex gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 motion-safe:animate-bounce" />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 motion-safe:animate-bounce motion-safe:[animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400 motion-safe:animate-bounce motion-safe:[animation-delay:300ms]" />
                    </span>
                    {t('pending')}
                  </p>
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {!historyOpen && (
            <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
              <label htmlFor={`${ids}-question`} className="sr-only">
                {t('composer.label')}
              </label>
              <div className="flex items-end gap-2 rounded-xl bg-white ring-1 ring-inset ring-slate-300 focus-within:ring-2 focus-within:ring-slate-400">
                <textarea
                  ref={inputRef}
                  id={`${ids}-question`}
                  rows={1}
                  value={draft}
                  maxLength={QUESTION_MAX}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={t('composer.placeholder')}
                  aria-describedby={hintId}
                  className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none sm:text-sm"
                />
                <button
                  type="submit"
                  aria-label={t('composer.send')}
                  disabled={!canSend}
                  className={`m-1 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 ${FOCUS_RING}`}
                >
                  <SendIcon className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
                <p id={hintId} className="hidden sm:block">
                  {t('composer.hint')}
                </p>
                {draft.length > COUNTER_FROM && (
                  <p aria-live="polite" className="ml-auto tabular-nums">
                    {t('composer.counter', { count: draft.length, max: QUESTION_MAX })}
                  </p>
                )}
              </div>
            </form>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.all ? t('history.confirmAllTitle') : t('history.confirmTitle')}
        message={confirm?.all ? t('history.confirmAllMessage') : t('history.confirmMessage', { title: confirm?.conversation?.title })}
        confirmLabel={t('history.confirm')}
        loadingLabel={t('history.deleting')}
        loading={assistant.deleting}
        error={confirmError}
        onConfirm={confirmDelete}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
