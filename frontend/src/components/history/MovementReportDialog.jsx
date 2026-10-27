import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Modal from '../Modal';
import ExitDocumentActions from '../exits/ExitDocumentActions';
import ShareDialog from '../exits/ShareDialog';
import { FOCUS_RING, SECONDARY } from '../exits/styles';
import { AlertIcon, ArrowInIcon, ArrowLeftIcon, ArrowOutIcon, ArrowRightIcon, ClockIcon, UndoIcon } from '../icons';
import { useMovementReport } from '../../hooks/useContainerHistory';
import { formatDateTime } from '../../utils/date';
import { formatDuration } from '../../utils/duration';
import { dwellCaption } from '../../utils/containerHistory';
import { formatPhone } from '../../utils/phone';

// Liens vers la fiche du véhicule, du chauffeur, ou l'appel : soulignés (on voit que ce sont des liens),
// cibles de 44 px sur téléphone et 24 px sur grand écran.
const LINK = `inline-flex min-h-11 w-fit items-center rounded font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 transition-colors hover:decoration-slate-700 sm:min-h-6 ${FOCUS_RING}`;

/** Section du rapport : titre (nom de la région) et lignes « libellé / valeur ». */
function Section({ title, tone = 'default', children }) {
  const titleId = useId();
  const frame = tone === 'warning' ? 'border-amber-200 bg-amber-50/60' : 'border-slate-200 bg-white';
  return (
    <section aria-labelledby={titleId} className={`rounded-xl border ${frame}`}>
      <h3 id={titleId} className="border-b border-inherit px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
        {title}
      </h3>
      <dl className="divide-y divide-slate-100 px-4">{children}</dl>
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="grid gap-1 py-2.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-slate-900">{children}</dd>
    </div>
  );
}

/** Tuile d'une durée : libellé (nom du groupe), valeur, précision. */
function DurationTile({ label, value, caption, tone = 'slate' }) {
  const labelId = useId();
  const tones = { slate: 'bg-slate-50 ring-slate-200', sky: 'bg-sky-50/70 ring-sky-200', emerald: 'bg-emerald-50/70 ring-emerald-200' };
  return (
    <div role="group" aria-labelledby={labelId} className={`rounded-xl px-4 py-3 ring-1 ring-inset ${tones[tone]}`}>
      <p id={labelId} className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <ClockIcon className="h-3.5 w-3.5" />
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
      {caption && <p className="mt-0.5 text-xs text-slate-600">{caption}</p>}
    </div>
  );
}

/** Temps passé sur le parc (après une entrée) ou dehors (après une sortie), selon ce qui a suivi. */
function SpanTile({ span }) {
  const { t, i18n } = useTranslation('history');
  const label = t(`report.span.${span.kind}`);
  const tone = span.kind === 'yard' ? 'emerald' : 'sky';
  if (span.outcome === 'final') return <DurationTile label={label} value={t('report.span.final')} caption={t('report.span.finalHint')} tone={tone} />;
  const caption = {
    left: t('report.span.left', { date: formatDateTime(span.to) }),
    on_yard: t('report.span.on_yard'),
    returned: t('report.span.returned', { date: formatDateTime(span.to) }),
    outside: t('report.span.outsideRunning'),
  }[span.outcome];
  return <DurationTile label={label} value={formatDuration(span.minutes, i18n.language)} caption={caption} tone={tone} />;
}

function ReportBody({ report, onShare }) {
  const { t, i18n } = useTranslation('history');
  const { t: tExits } = useTranslation('exits');
  const { movement, vehicle, driver, mission, exit_document: slip, span, dwell } = report;
  const cancelled = Boolean(movement.cancelled_at);
  const isExit = movement.movement_type === 'OUT';
  const missionText = mission
    ? {
        open: t('report.mission.open', { date: formatDateTime(mission.started_at) }),
        ended: mission.ended_by_full_name
          ? t('report.mission.endedBy', { date: formatDateTime(mission.ended_at), name: mission.ended_by_full_name })
          : t('report.mission.ended', { date: formatDateTime(mission.ended_at) }),
        cancelled: t('report.mission.cancelled'),
      }[mission.state]
    : null;

  return (
    <div className="space-y-4">
      {/* Repères : nature du mouvement, état, origine. */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
            isExit ? 'bg-sky-50 text-sky-800 ring-sky-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
          }`}
        >
          {isExit ? <ArrowOutIcon className="h-3.5 w-3.5" /> : <ArrowInIcon className="h-3.5 w-3.5" />}
          {movement.movement_type}
        </span>
        {cancelled ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/25">
            <UndoIcon className="h-3.5 w-3.5" />
            {t('report.cancelled')}
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">{t('report.active')}</span>
        )}
      </div>

      {/* Durées : ce qui a suivi ce mouvement, et le temps de séjour du conteneur. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {span ? (
          <SpanTile span={span} />
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-inset ring-slate-200">
            <AlertIcon className="h-4 w-4 shrink-0 text-slate-500" />
            {t('report.cancelledSpan')}
          </p>
        )}
        <DurationTile label={t('dwell.label')} value={dwell ? formatDuration(dwell.minutes, i18n.language) : '—'} caption={dwellCaption(dwell, t)} />
      </div>
      {dwell?.reconstructed && <p className="text-xs text-slate-500">{t('dwell.reconstructed')}</p>}

      {cancelled && (
        <Section title={t('report.sections.cancellation')} tone="warning">
          <Row label={t('report.fields.cancelledAt')}>{formatDateTime(movement.cancelled_at)}</Row>
          {movement.cancelled_by_full_name && <Row label={t('report.fields.cancelledBy')}>{movement.cancelled_by_full_name}</Row>}
          {movement.cancel_reason && <Row label={t('report.fields.cancelReason')}>« {movement.cancel_reason} »</Row>}
        </Section>
      )}

      <Section title={t('report.sections.record')}>
        <Row label={t('report.fields.date')}>
          <time dateTime={movement.movement_datetime} className="tabular-nums">
            {formatDateTime(movement.movement_datetime)}
          </time>
        </Row>
        <Row label={t('report.fields.author')}>{movement.user_full_name ?? <span className="text-slate-500">{t('card.unknownAuthor')}</span>}</Row>
        {movement.created_at && <Row label={t('report.fields.recordedAt')}>{formatDateTime(movement.created_at)}</Row>}
        <Row label={t('report.fields.source')}>{t(`report.source.${movement.source}`, { defaultValue: movement.source })}</Row>
      </Section>

      <Section title={t('report.sections.transport')}>
        <Row label={t('report.fields.vehicle')}>
          {vehicle ? (
            <>
              <Link to={`/vehicles/${vehicle.id}`} className={`${LINK} font-mono`}>
                {vehicle.plate_number}
              </Link>
              <span className="block text-xs text-slate-600">
                {[t(`vehicleTypes.${vehicle.type}`, { defaultValue: vehicle.type }), vehicle.trailer_plate_number ? t('report.fields.trailer', { plate: vehicle.trailer_plate_number }) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </>
          ) : (
            <span className="text-slate-500">{t('report.noVehicle')}</span>
          )}
        </Row>
        <Row label={t('report.fields.driver')}>
          {driver ? (
            <>
              {/* Nom, puis téléphone (entier, jamais tronqué) sur sa propre ligne. */}
              <span className="block">
                <Link to={`/drivers/${driver.id}`} className={LINK}>
                  {driver.name}
                </Link>
              </span>
              {driver.phone && (
                <span className="block">
                  <a href={`tel:${driver.phone}`} className={`${LINK} tabular-nums`}>
                    {formatPhone(driver.phone)}
                  </a>
                </span>
              )}
              {driver.permit_number && <span className="block text-xs text-slate-600">{t('report.fields.permit', { number: driver.permit_number })}</span>}
            </>
          ) : (
            <span className="text-slate-500">{t('report.noDriver')}</span>
          )}
        </Row>
        {missionText && <Row label={t('report.fields.mission')}>{missionText}</Row>}
      </Section>

      {isExit && (
        <Section title={t('report.sections.slip')}>
          {slip ? (
            <>
              <Row label={t('report.fields.number')}>
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold">{slip.document_number}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                      slip.cancelled_at ? 'bg-red-50 text-red-700 ring-red-600/20' : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                    }`}
                  >
                    {slip.cancelled_at ? t('report.slipCancelled') : t('report.slipValid')}
                  </span>
                </span>
              </Row>
              <Row label={t('report.fields.destination')}>
                <span className="block">{[tExits(`destinationTypes.${slip.destination_type}`), slip.destination_name].filter(Boolean).join(' · ')}</span>
                {slip.destination_address && <span className="block text-xs text-slate-600">{slip.destination_address}</span>}
              </Row>
              <Row label={t('report.fields.reason')}>
                <span className="block">{tExits(`reasons.${slip.reason}`)}</span>
                {slip.reason_note && <span className="block text-xs text-slate-600">{slip.reason_note}</span>}
              </Row>
              {slip.vessel_name && (
                <Row label={t('report.fields.vessel')}>{[slip.vessel_name, slip.voyage_number ? t('report.voyage', { voyage: slip.voyage_number }) : null].filter(Boolean).join(' · ')}</Row>
              )}
              {slip.seal_number && (
                <Row label={t('report.fields.seal')}>
                  <span className="font-mono">{slip.seal_number}</span>
                </Row>
              )}
              {slip.notes && (
                <Row label={t('report.fields.notes')}>
                  <span className="whitespace-pre-line">{slip.notes}</span>
                </Row>
              )}
              <Row label={t('report.fields.treated')}>{slip.processed ? t('report.yes') : t('report.no')}</Row>
              {slip.issued_by_name && <Row label={t('report.fields.issuedBy')}>{slip.issued_by_name}</Row>}
              <div className="py-3">
                {slip.cancelled_at && <p className="mb-2 text-xs text-red-700">{t('report.slipCancelledNote')}</p>}
                <ExitDocumentActions document={slip} onShare={onShare} />
              </div>
            </>
          ) : (
            <p className="py-3 text-sm text-slate-600">{t('report.noSlip')}</p>
          )}
        </Section>
      )}
    </div>
  );
}

/**
 * Détail d'un mouvement de l'historique (l'action « Voir ») : un rapport complet selon qu'il s'agit d'une
 * entrée ou d'une sortie — qui, quand, véhicule, chauffeur, mission, bon de sortie, annulation — avec le
 * temps passé sur le parc ou dehors et le temps de séjour du conteneur. On passe d'un mouvement à l'autre
 * sans fermer la fenêtre.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {number} props.containerId
 * @param {string} props.containerNumber
 * @param {number|null} props.movementId
 * @param {boolean} [props.canShare=false] - peut partager le bon avec le chauffeur (containers:process)
 * @param {(movementId: number) => void} props.onNavigate
 * @param {() => void} props.onClose
 */
export default function MovementReportDialog({ open, containerId, containerNumber, movementId, canShare = false, onNavigate, onClose }) {
  const { t } = useTranslation('history');
  // Partage du bon : la fenêtre de partage remplace le rapport (jamais deux fenêtres l'une sur l'autre),
  // puis le rapport revient tel quel.
  const [sharing, setSharing] = useState(false);
  const report = useMovementReport(open ? containerId : null, open ? movementId : null);
  const data = report.data;
  const movement = data?.movement;
  const ready = Boolean(movement) && !report.isError;
  const slip = ready ? data.exit_document : null;
  const onShare = canShare && slip && !slip.cancelled_at ? () => setSharing(true) : undefined;

  // Pendant la lecture du mouvement suivant, l'ancien rapport reste affiché (atténué) : on ne navigue pas
  // depuis lui.
  const browsing = ready && !report.isPlaceholderData;

  return (
    <>
      <Modal
        open={open && !sharing}
        size="xl"
        title={ready ? t(`kinds.${movement.kind}`) : t('report.loadingTitle')}
        description={ready ? t('report.description', { date: formatDateTime(movement.movement_datetime), number: containerNumber, seq: movement.seq }) : undefined}
        onClose={onClose}
      >
        {report.isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p>{report.error?.message || t('report.error')}</p>
            <button type="button" onClick={() => report.refetch()} className={`${SECONDARY} mt-3`}>
              {t('report.retry')}
            </button>
          </div>
        ) : !ready ? (
          <div role="status" aria-busy="true" className="space-y-3">
            <span className="sr-only">{t('report.loading')}</span>
            <p aria-hidden="true" className="text-sm text-slate-500">
              {t('report.loading')}
            </p>
            <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
              <div className="h-24 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-24 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div aria-hidden="true" className="h-40 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ) : (
          <div
            data-testid="report-body"
            aria-busy={report.isPlaceholderData || undefined}
            className={`motion-safe:transition-opacity ${report.isPlaceholderData ? 'opacity-60' : 'opacity-100'}`}
          >
            <ReportBody report={data} onShare={onShare} />
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <nav aria-label={t('report.navigation')} className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => onNavigate(data.previous.id)} disabled={!browsing || !data.previous} className={SECONDARY}>
              <ArrowLeftIcon className="h-4 w-4" />
              <span>{t('report.previous')}</span>
            </button>
            <button type="button" onClick={() => onNavigate(data.next.id)} disabled={!browsing || !data.next} className={SECONDARY}>
              <span>{t('report.next')}</span>
              <ArrowRightIcon className="h-4 w-4" />
            </button>
          </nav>
          <button type="button" onClick={onClose} className={SECONDARY}>
            {t('report.close')}
          </button>
        </div>
      </Modal>
      <ShareDialog open={open && sharing} document={slip} onClose={() => setSharing(false)} />
    </>
  );
}
