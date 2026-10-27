import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MovementReportDialog from './MovementReportDialog';
import { FOCUS_RING } from '../exits/styles';
import { ArrowInIcon, ArrowOutIcon, ClockIcon, DownloadIcon, EyeIcon, PrinterIcon, TruckIcon, UndoIcon, UserIcon } from '../icons';
import { useExitDocuments } from '../../hooks/useExitDocuments';
import { usePdfActions } from '../../hooks/usePdfActions';
import { fetchContainerHistoryPdf } from '../../services/containerHistoryService';
import { movementKinds } from '../../utils/containerHistory';
import { formatDateTime } from '../../utils/date';
import { containerHistoryFileName } from '../../utils/pdfFiles';

const COMPACT = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9 ${FOCUS_RING}`;

/** Un mouvement de la liste : ce qu'il est, quand, qui, véhicule et chauffeur — et une seule action, « Voir ». */
function MovementItem({ movement, kind, slipNumber, last, onView }) {
  const { t } = useTranslation('history');
  const cancelled = Boolean(movement.cancelled_at);
  const isOut = movement.movement_type === 'OUT';
  const Icon = cancelled ? UndoIcon : isOut ? ArrowOutIcon : ArrowInIcon;
  const iconTone = cancelled ? 'bg-slate-100 text-slate-500 ring-slate-200' : isOut ? 'bg-sky-50 text-sky-700 ring-sky-200' : 'bg-green-50 text-green-700 ring-green-200';
  const label = t(`short.${kind}`);
  const date = formatDateTime(movement.movement_datetime);

  return (
    <li className="relative flex gap-3 pb-5 last:pb-0 sm:gap-4">
      {/* Fil de la chronologie, jusqu'au mouvement suivant. */}
      {!last && <span className="absolute left-[1.125rem] top-10 h-[calc(100%-2.5rem)] w-px bg-slate-200" aria-hidden="true" />}
      <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${iconTone}`} aria-hidden="true">
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className={`text-sm font-semibold ${cancelled ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-900'}`}>
              {label} <span className="font-mono text-xs font-medium text-slate-500 no-underline">{movement.movement_type}</span>
            </p>
            {cancelled && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">{t('card.cancelled')}</span>
            )}
            {movement.source === 'migration' && (
              <span title={t('card.importedHint')} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
                {t('card.imported')}
              </span>
            )}
            <time dateTime={movement.movement_datetime} className="text-sm tabular-nums text-slate-600">
              {date}
            </time>
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <UserIcon className="h-3.5 w-3.5 text-slate-500" />
              {movement.user_full_name ? t('card.by', { name: movement.user_full_name }) : t('card.unknownAuthor')}
            </span>
            {movement.vehicle_plate && (
              <span className="flex items-center gap-1.5">
                <TruckIcon className="h-3.5 w-3.5 text-slate-500" />
                <span className="font-mono">{movement.vehicle_plate}</span>
              </span>
            )}
            {movement.driver_name && <span>{movement.driver_name}</span>}
            {slipNumber && <span className="font-mono text-slate-700">{t('card.slip', { number: slipNumber })}</span>}
          </p>
        </div>
        <button type="button" onClick={onView} aria-label={t('card.viewAria', { label, date })} className={`${COMPACT} self-start`}>
          <EyeIcon className="h-4 w-4" />
          {t('card.view')}
        </button>
      </div>
    </li>
  );
}

/**
 * Historique des mouvements d'un conteneur (fiche) : chaque entrée et chaque sortie, du plus récent au plus
 * ancien, avec une seule action « Voir » qui ouvre son rapport complet. L'historique entier se télécharge
 * ou s'imprime en PDF en un clic.
 *
 * @param {Object} props
 * @param {{ id: number, container_number: string, movements?: Object[] }} props.container
 * @param {boolean} [props.canShare=false] - partager un bon depuis un rapport (containers:process)
 */
export default function MovementHistory({ container, canShare = false }) {
  const { t } = useTranslation('history');
  const movements = container.movements ?? [];
  const total = movements.length;
  const kinds = movementKinds(movements);
  // Bons du conteneur : déjà lus par la carte « Bons de sortie » (même requête, servie par le cache).
  const { data: slips } = useExitDocuments(container.id);
  const slipByMovement = new Map((slips ?? []).map((slip) => [slip.movement_id, slip.document_number]));
  const [viewing, setViewing] = useState(null);

  const fetchPdf = useCallback(() => fetchContainerHistoryPdf(container.id), [container.id]);
  const pdf = usePdfActions(fetchPdf, containerHistoryFileName(container.container_number));
  const number = container.container_number;

  return (
    <section aria-labelledby="history-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="history-title" className="text-base font-semibold text-slate-900">
            {t('card.title')}
          </h2>
          <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
            {t('card.count', { count: total })}
          </p>
        </div>
        {total > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={pdf.download} disabled={Boolean(pdf.pending)} aria-label={t('pdf.downloadAria', { number })} className={COMPACT}>
              <DownloadIcon className="h-4 w-4" />
              {pdf.pending === 'download' ? t('pdf.downloading') : t('pdf.download')}
            </button>
            <button type="button" onClick={pdf.print} disabled={Boolean(pdf.pending)} aria-label={t('pdf.printAria', { number })} className={COMPACT}>
              <PrinterIcon className="h-4 w-4" />
              {pdf.pending === 'print' ? t('pdf.printing') : t('pdf.print')}
            </button>
          </div>
        )}
      </div>
      {pdf.error && (
        <p role="alert" className="mx-5 mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          {pdf.error}
        </p>
      )}
      {total === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
            <ClockIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">{t('card.emptyTitle')}</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">{t('card.emptyText')}</p>
        </div>
      ) : (
        <ol aria-label={t('card.list')} className="px-5 py-5">
          {movements.map((movement, index) => (
            <MovementItem
              key={movement.id}
              movement={movement}
              kind={kinds.get(movement.id)}
              slipNumber={slipByMovement.get(movement.id)}
              last={index === total - 1}
              onView={() => setViewing(movement.id)}
            />
          ))}
        </ol>
      )}
      <MovementReportDialog
        open={viewing !== null}
        containerId={container.id}
        containerNumber={number}
        movementId={viewing}
        canShare={canShare}
        onNavigate={setViewing}
        onClose={() => setViewing(null)}
      />
    </section>
  );
}
