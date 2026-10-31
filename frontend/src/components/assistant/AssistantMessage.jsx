import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertIcon, ArrowRightIcon, ClockIcon, InfoIcon, RefreshIcon } from '../icons';
import { formatDateTime } from '../../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';

// Réponse qui n'en est pas une (refus, panne, mode réduit, précision) : bandeau discret, icône et libellé
// (la couleur n'est jamais le seul indice).
const NOTICE = {
  refus: 'bg-slate-50 text-slate-700 ring-slate-200',
  precision: 'bg-sky-50 text-sky-900 ring-sky-200',
  degrade: 'bg-amber-50 text-amber-900 ring-amber-200',
  erreur: 'bg-red-50 text-red-900 ring-red-200',
};

/** Texte de la réponse : valeurs réelles en gras (montant ou date jamais coupés), liées à leur fiche quand elle existe. */
function Parts({ parts, onNavigate }) {
  return parts.map((part, index) => {
    if (part.type !== 'value') return <span key={index}>{part.text}</span>;
    if (!part.href) {
      return (
        <strong key={index} className="whitespace-nowrap font-semibold tabular-nums text-slate-900">
          {part.text}
        </strong>
      );
    }
    return (
      <Link
        key={index}
        to={part.href}
        onClick={onNavigate}
        className={`rounded-sm font-semibold tabular-nums text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-900 ${FOCUS_RING}`}
      >
        {part.text}
      </Link>
    );
  });
}

function Sources({ sources, dataAsOf, onNavigate }) {
  const { t } = useTranslation('assistant');
  if (!sources?.length && !dataAsOf) return null;
  return (
    <div className="mt-2 flex flex-col gap-1.5 pl-1">
      {sources?.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-600">{t('sources.title')} :</span>
          {sources.map((source) => (
            <Link
              key={source.href}
              to={source.href}
              onClick={onNavigate}
              className={`inline-flex min-h-8 items-center gap-1 rounded-full bg-white px-2.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 transition-colors hover:bg-slate-50 hover:text-slate-900 ${FOCUS_RING}`}
            >
              {t(`sources.${source.key}`, { defaultValue: t('sources.screen') })}
              <ArrowRightIcon className="h-3 w-3" />
            </Link>
          ))}
        </div>
      )}
      {dataAsOf && (
        <p className="flex items-center gap-1 text-xs text-slate-600">
          <ClockIcon className="h-3.5 w-3.5" />
          {t('asOf', { date: formatDateTime(dataAsOf) })}
        </p>
      )}
    </div>
  );
}

/**
 * Un message de la conversation : question de la personne, réponse de l'assistant (avec sources et heure des
 * données), ou erreur d'envoi (avec « Réessayer »).
 */
export default function AssistantMessage({ message, onNavigate, onPickCandidate, onRetry, disabled }) {
  const { t } = useTranslation('assistant');

  if (message.role === 'user') {
    return (
      <li className="flex justify-end">
        <div className="max-w-[85%]">
          <p className="sr-only">{t('you')} :</p>
          <p className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-slate-900 px-4 py-2.5 text-sm text-white [overflow-wrap:anywhere]">{message.text}</p>
        </div>
      </li>
    );
  }

  if (message.role === 'error') {
    return (
      <li>
        <div role="alert" className="flex flex-wrap items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-inset ring-red-200">
          <AlertIcon className="mt-0.5 h-4 w-4" />
          <p className="min-w-0 flex-1">{message.text}</p>
          {message.retry && (
            <button
              type="button"
              onClick={() => onRetry(message.retry)}
              disabled={disabled}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-medium text-red-900 ring-1 ring-inset ring-red-200 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              <RefreshIcon className="h-4 w-4" />
              {t('retry')}
            </button>
          )}
        </div>
      </li>
    );
  }

  const notice = NOTICE[message.status];
  return (
    <li className="flex flex-col items-start">
      <p className="sr-only">{t('assistant')} :</p>
      <div className={`max-w-[92%] rounded-2xl rounded-bl-md px-4 py-3 text-sm leading-relaxed ${notice ? `ring-1 ring-inset ${notice}` : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200'}`}>
        {(notice || message.quick) && (
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
            {notice ? <InfoIcon className="h-3.5 w-3.5" /> : null}
            {notice ? t(`status.${message.status}`) : t('quickBadge')}
          </p>
        )}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          <Parts parts={message.parts || []} onNavigate={onNavigate} />
        </p>
        {message.candidates?.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium">{t('candidates')}</p>
            <ul className="flex flex-wrap gap-2">
              {message.candidates.map((candidate) => (
                <li key={candidate.label}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPickCandidate(message, candidate)}
                    className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-white px-3 text-left text-sm font-medium text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    {candidate.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <Sources sources={message.sources} dataAsOf={message.data_as_of} onNavigate={onNavigate} />
    </li>
  );
}
