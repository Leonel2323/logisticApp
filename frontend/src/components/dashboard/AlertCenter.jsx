import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useFromHere, useHereAsReturn } from '../../hooks/useReturnTo';
import { formatNumber } from '../../i18n/format';
import { formatAmount } from '../../utils/billing';
import { formatDate } from '../../utils/date';
import { AlertIcon, CheckCircleIcon, ChevronRightIcon, ClockIcon, InfoIcon } from '../icons';
import Panel, { FOCUS_RING, LINK, PanelUnavailable, SkeletonRows } from './Panel';

const VISIBLE = 3;

// Gravité : icône + libellé + teinte (la couleur ne porte jamais le sens seule).
const SEVERITIES = {
  critical: { icon: AlertIcon, badge: 'bg-red-50 text-red-800 ring-red-600/20', bar: 'bg-red-600' },
  high: { icon: ClockIcon, badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', bar: 'bg-amber-500' },
  medium: { icon: InfoIcon, badge: 'bg-slate-100 text-slate-700 ring-slate-500/20', bar: 'bg-slate-400' },
};

// Pour chaque alerte : la liste filtrée qui la montre en entier (s'il en existe une) et la fiche
// (ou le formulaire, quand la correction se fait là et que le compte peut modifier) de chaque ligne.
const ALERTS = {
  bookings_en_retard: { list: '/bookings?status=retard', record: (item) => `/bookings/${item.id}` },
  bookings_echeance_proche: { record: (item) => `/bookings/${item.id}` },
  sorties_a_finaliser: { list: '/containers?status=en_cours', record: (item) => `/containers/${item.id}` },
  bookings_sans_echeance: { record: (item) => `/bookings/${item.id}`, fix: { permission: 'bookings:update', to: (item) => `/bookings/${item.id}/edit` } },
  bookings_surcharges: { record: (item) => `/bookings/${item.id}` },
  // containers:update seul ne permet de modifier que ses propres conteneurs : le raccourci n'est
  // proposé qu'à qui peut modifier n'importe lequel (jamais une action que le serveur refuserait).
  conteneurs_sans_client: { record: (item) => `/containers/${item.id}`, fix: { permission: 'containers:update_any', to: (item) => `/containers/${item.id}/edit` } },
  // Facturation : chaque ligne ouvre son dossier (la caution : le dossier de sa ligne).
  factures_impayees: { record: (item) => `/facturation/dossiers/${item.file_id}` },
  pieces_manquantes: { record: (item) => `/facturation/dossiers/${item.file_id}` },
  cautions_a_recuperer: { record: (item) => `/facturation/dossiers/${item.file_id}` },
};

/** Ligne d'une alerte : l'enregistrement concerné et ce qui le date. */
function itemText(key, item, t) {
  const client = item.client_name ?? t('alerts.noClient');
  switch (key) {
    case 'bookings_en_retard':
      return { title: item.booking_number, meta: [t('alerts.meta.daysLate', { count: item.days_late }), t('alerts.meta.remaining', { count: item.remaining }), client] };
    case 'bookings_echeance_proche':
      return {
        title: item.booking_number,
        meta: [
          item.days_left === 0 ? t('alerts.meta.dueToday') : t('alerts.meta.dueIn', { count: item.days_left, date: formatDate(item.end_date) }),
          t('alerts.meta.remaining', { count: item.remaining }),
          client,
        ],
      };
    case 'sorties_a_finaliser':
      return { title: item.container_number, meta: [t('alerts.meta.exitedAgo', { count: item.days_since_exit ?? 0 }), client] };
    case 'bookings_sans_echeance':
      return { title: item.booking_number, meta: [t('alerts.meta.remaining', { count: item.remaining }), client] };
    case 'bookings_surcharges':
      return { title: item.booking_number, meta: [t('alerts.meta.overAttached', { attached: item.attached, planned: item.planned_quantity }), client] };
    case 'conteneurs_sans_client':
      return { title: item.container_number, meta: [item.booking_number ? t('alerts.meta.booking', { number: item.booking_number }) : t('alerts.meta.noBooking')] };
    case 'factures_impayees':
      return {
        title: item.number,
        meta: [t('alerts.meta.unpaidSince', { count: item.days_overdue }), t('alerts.meta.balance', { amount: formatAmount(item.balance) }), client],
      };
    case 'pieces_manquantes':
      return { title: item.number, meta: [t('alerts.meta.missing', { count: item.missing_count }), t('alerts.meta.waiting', { count: item.days_waiting }), client] };
    case 'cautions_a_recuperer':
      return {
        title: item.number,
        meta: [item.label, formatAmount(item.amount), item.third_party_name, t('alerts.meta.heldFor', { count: item.days_held }), client],
      };
    default:
      return { title: String(item.id), meta: [] };
  }
}

function AlertGroup({ alert }) {
  const { t } = useTranslation('dashboard');
  const { can } = useAuth();
  const linkState = useFromHere();
  const formState = { returnTo: useHereAsReturn() };
  const [expanded, setExpanded] = useState(false);
  const severity = SEVERITIES[alert.severity] ?? SEVERITIES.medium;
  const SeverityIcon = severity.icon;
  const config = ALERTS[alert.key] ?? {};
  const fix = config.fix && can(config.fix.permission) ? config.fix : null;
  const shown = expanded ? alert.items : alert.items.slice(0, VISIBLE);
  const hidden = alert.items.length - VISIBLE;
  const listId = `alert-${alert.key}`;

  return (
    <li className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
      <span className={`absolute inset-y-0 left-0 w-1 ${severity.bar}`} aria-hidden="true" />
      <div className="py-3 pr-3 pl-4 sm:pr-4 sm:pl-5">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${severity.badge}`}>
                <SeverityIcon className="h-3.5 w-3.5" />
                {t(`alerts.severity.${alert.severity}`)}
              </span>
              <span className="font-semibold text-slate-900">{t(`alerts.types.${alert.key}.title`)}</span>
            </p>
            <p className="mt-1 text-sm text-pretty text-slate-600">{t(`alerts.types.${alert.key}.rule`, { days: alert.days })}</p>
          </div>
          <span className="text-2xl font-semibold text-slate-900 tabular-nums" aria-label={t('alerts.countLabel', { count: alert.count })}>
            {formatNumber(alert.count)}
          </span>
        </div>

        <ul id={listId} className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
          {shown.map((item) => {
            const { title, meta } = itemText(alert.key, item, t);
            return (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                <div className="min-w-0">
                  <Link to={config.record(item)} state={linkState} className={`${LINK} font-mono text-sm break-all`}>
                    {title}
                  </Link>
                  <p className="text-xs text-slate-500">{meta.filter(Boolean).join(' · ')}</p>
                </div>
                {fix && (
                  <Link to={fix.to(item)} state={formState} className={`inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}>
                    {t(`alerts.types.${alert.key}.fix`)}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          {hidden > 0 && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((value) => !value)}
              className={`min-h-11 rounded-lg text-sm font-medium text-slate-700 hover:text-slate-900 ${FOCUS_RING}`}
            >
              {expanded ? t('alerts.showLess') : t('alerts.showMore', { count: hidden })}
            </button>
          )}
          {expanded && alert.count > alert.items.length && (
            <span className="text-xs text-slate-500">{t('alerts.partial', { shown: alert.items.length, count: alert.count })}</span>
          )}
          {config.list && (
            <Link to={config.list} className={`ml-auto inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-slate-900 hover:underline ${FOCUS_RING}`}>
              {t('alerts.openList', { count: alert.count })}
              <ChevronRightIcon className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Centre d'alertes : ce qui demande une intervention, du plus urgent au moins urgent. Chaque règle
 * est écrite sous son titre (explicable) ; chaque ligne ouvre le dossier concerné.
 * @param {{ query: import('@tanstack/react-query').UseQueryResult, onRetry: () => void, retrying: boolean }} props
 */
export default function AlertCenter({ query, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const data = query.data;
  const active = (data?.alerts ?? []).filter((alert) => alert.count > 0);

  let content;
  if (query.isPending) content = <SkeletonRows rows={4} />;
  else if (query.isError) content = <PanelUnavailable message={query.error?.message} onRetry={onRetry} retrying={retrying} />;
  else if (active.length === 0 && data.unavailable.length === 0)
    content = (
      <p className="flex flex-1 items-center gap-3 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
        <CheckCircleIcon className="h-5 w-5 shrink-0" />
        {t('alerts.none')}
      </p>
    );
  else
    content = (
      <>
        {active.length > 0 && (
          <ul className="space-y-3" aria-label={t('alerts.listLabel')}>
            {active.map((alert) => (
              <AlertGroup key={alert.key} alert={alert} />
            ))}
          </ul>
        )}
        {data.unavailable.length > 0 && (
          <div className={active.length > 0 ? 'mt-3' : ''}>
            <PanelUnavailable message={t('alerts.someUnavailable')} onRetry={onRetry} retrying={retrying} />
          </div>
        )}
      </>
    );

  return (
    <Panel
      title={t('alerts.title')}
      description={data ? t('alerts.description', { date: formatDate(data.as_of) }) : t('alerts.descriptionLoading')}
      action={
        data && data.total > 0 ? (
          <span className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white tabular-nums">{t('alerts.total', { count: data.total })}</span>
        ) : null
      }
    >
      {content}
    </Panel>
  );
}
