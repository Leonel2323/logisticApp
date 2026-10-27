import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { CheckIcon, CopyIcon, LinkIcon, ShareIcon } from '../icons';
import { useCreateShareLink, useRevokeShareLink, useShareLinks } from '../../hooks/useExitDocuments';
import { LANGUAGES } from '../../i18n/languages';
import { formatDateTime } from '../../utils/date';
import { DEFAULT_SHARE_HOURS, SHARE_DURATIONS } from '../../utils/exits';
import { FOCUS_RING, PRIMARY, SECONDARY } from './styles';

const STATE_STYLES = {
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  expired: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  revoked: 'bg-red-50 text-red-800 ring-red-600/20',
};

/** Choix parmi quelques options (durée, langue) : boutons radio natifs, présentés en segments. */
function Segments({ legend, name, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-700">{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            lang={option.lang}
            className="relative inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-focus-visible:ring-offset-1"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Partage d'un bon de sortie avec le chauffeur (ou une autre personne autorisée) : un lien qui expire et
 * se révoque, ouvrable sans compte. Le jeton n'est montré qu'à la création ; ensuite la liste ne montre
 * que l'état de chaque lien (actif, expiré, révoqué), ses dates et le nombre d'ouvertures.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, document_number: string, language: string }|null} props.document
 * @param {() => void} props.onClose
 */
export default function ShareDialog({ open, document, onClose }) {
  const { t } = useTranslation('exits');
  const ids = useId();
  const createRef = useRef(null);
  const urlRef = useRef(null);
  const copyTimer = useRef(null);
  const [hours, setHours] = useState(DEFAULT_SHARE_HOURS);
  const [language, setLanguage] = useState(document?.language ?? 'fr');
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);
  const [revokeCandidate, setRevokeCandidate] = useState(null);
  const [revokeError, setRevokeError] = useState(null);

  const links = useShareLinks(document?.id, { enabled: open });
  const createLink = useCreateShareLink();
  const revokeLink = useRevokeShareLink();

  // Chaque ouverture repart de zéro : le jeton d'une précédente ouverture n'est jamais réaffiché.
  useEffect(() => {
    if (open) {
      setHours(DEFAULT_SHARE_HOURS);
      setLanguage(document?.language ?? 'fr');
      setCreated(null);
      setCopied(false);
      setError(null);
      setRevokeCandidate(null);
      setRevokeError(null);
    }
    return () => clearTimeout(copyTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, document?.id]);

  if (!document) return null;
  const number = document.document_number;
  const canSystemShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  function submit(event) {
    event.preventDefault();
    setError(null);
    createLink.mutate(
      { documentId: document.id, data: { expires_in_hours: hours, language } },
      {
        onSuccess: (result) => setCreated(result),
        onError: (err) => setError(err?.message || t('errors.share')),
      }
    );
  }

  async function copy() {
    clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      // Copie refusée par le navigateur : le lien est sélectionné, Ctrl+C suffit.
      urlRef.current?.focus();
      urlRef.current?.select();
      setCopied(false);
    }
    copyTimer.current = setTimeout(() => setCopied(false), 4000);
  }

  async function systemShare() {
    try {
      await navigator.share({ title: t('share.systemTitle', { number }), text: t('share.systemText', { number }), url: created.url });
    } catch {
      // Partage annulé par la personne : rien à signaler.
    }
  }

  function revoke(link) {
    setRevokeError(null);
    revokeLink.mutate(
      { documentId: document.id, linkId: link.id },
      {
        onSuccess: () => setRevokeCandidate(null),
        onError: (err) => setRevokeError(err?.message || t('errors.revoke')),
      }
    );
  }

  const durationOptions = SHARE_DURATIONS.map(({ hours: value, key }) => ({ value, label: t(`share.durations.${key}`) }));
  const languageOptions = LANGUAGES.map(({ code, label }) => ({ value: code, label, lang: code }));
  const list = links.data ?? [];

  return (
    <Modal open={open} title={t('share.title', { number })} description={t('share.description')} onClose={onClose} busy={createLink.isPending} size="lg" initialFocusRef={createRef}>
      {document.cancelled_at ? (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/20">
          {t('share.cancelledNotice')}
        </p>
      ) : created ? (
        <section aria-labelledby={`${ids}-created`} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <h3 id={`${ids}-created`} className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <CheckIcon className="h-4 w-4" />
            {t('share.createdTitle')}
          </h3>
          <label htmlFor={`${ids}-url`} className="mt-3 block text-xs font-medium text-slate-600">
            {t('share.linkLabel')}
          </label>
          <input
            ref={urlRef}
            id={`${ids}-url`}
            type="text"
            readOnly
            value={created.url}
            onFocus={(event) => event.target.select()}
            className={`mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 ${FOCUS_RING}`}
          />
          <p className="mt-2 text-xs text-slate-600">{t('share.expiresOn', { date: formatDateTime(created.link.expires_at) })}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={copy} className={PRIMARY}>
              {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
              {copied ? t('share.copied') : t('share.copy')}
            </button>
            {canSystemShare && (
              <button type="button" onClick={systemShare} className={SECONDARY}>
                <ShareIcon className="h-4 w-4" />
                {t('share.system')}
              </button>
            )}
            <button type="button" onClick={() => { setCreated(null); setCopied(false); }} className={SECONDARY}>
              {t('share.newLink')}
            </button>
          </div>
          <p className="mt-3 flex gap-2 text-xs text-amber-900">
            <LinkIcon className="mt-0.5 h-3.5 w-3.5 text-amber-700" />
            {t('share.createdWarning')}
          </p>
          <span role="status" aria-live="polite" className="sr-only">
            {copied ? t('share.copied') : ''}
          </span>
        </section>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Segments legend={t('share.duration')} name={`${ids}-hours`} options={durationOptions} value={hours} onChange={setHours} />
          <Segments legend={t('share.language')} name={`${ids}-language`} options={languageOptions} value={language} onChange={setLanguage} />
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
              {error}
            </p>
          )}
          <button ref={createRef} type="submit" disabled={createLink.isPending} className={`${PRIMARY} w-full sm:w-auto`}>
            <LinkIcon className="h-4 w-4" />
            {createLink.isPending ? t('share.creating') : t('share.create')}
          </button>
        </form>
      )}

      <section aria-labelledby={`${ids}-existing`} className="mt-6">
        <h3 id={`${ids}-existing`} className="text-sm font-semibold text-slate-900">
          {t('share.existing')}
        </h3>
        {links.isError ? (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {links.error?.message || t('share.loadError')}
          </p>
        ) : links.isLoading ? (
          <div className="mt-2 h-14 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
        ) : list.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">{t('share.none')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {list.map((link) => {
              const createdOn = formatDateTime(link.created_at);
              const confirming = revokeCandidate === link.id;
              return (
                <li key={link.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-sm">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATE_STYLES[link.state]}`}>{t(`share.state.${link.state}`)}</span>
                      <span className="text-slate-700">{t('share.createdBy', { date: createdOn })}</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {t('share.expires', { date: formatDateTime(link.expires_at) })} ·{' '}
                      {link.access_count > 0 ? (
                        <>
                          {t('share.opened', { count: link.access_count })}
                          {link.last_accessed_at && <> ({t('share.lastOpened', { date: formatDateTime(link.last_accessed_at) })})</>}
                        </>
                      ) : (
                        t('share.neverOpened')
                      )}
                    </p>
                  </div>
                  {link.state === 'active' &&
                    (confirming ? (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setRevokeCandidate(null)} disabled={revokeLink.isPending} className={SECONDARY}>
                          {t('dialog.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => revoke(link)}
                          disabled={revokeLink.isPending}
                          className={`${SECONDARY} border-red-300 text-red-700 hover:bg-red-50`}
                        >
                          {revokeLink.isPending ? t('share.revoking') : t('share.revoke')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setRevokeError(null);
                          setRevokeCandidate(link.id);
                        }}
                        aria-label={t('share.revokeAria', { date: createdOn })}
                        className={`${SECONDARY} border-red-200 text-red-700 hover:bg-red-50`}
                      >
                        {t('share.revoke')}
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
        {revokeError && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {revokeError}
          </p>
        )}
      </section>

      <div className="mt-6 flex justify-end">
        <button type="button" onClick={onClose} disabled={createLink.isPending} className={SECONDARY}>
          {t('share.close')}
        </button>
      </div>
    </Modal>
  );
}
