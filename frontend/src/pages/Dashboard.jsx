import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useDashboard } from '../hooks/useDashboard';
import { currentLocale, formatLongDate, formatNumber } from '../i18n/format';
import { CUSTOM_PRESET, periodSearch, readPeriod } from '../utils/dashboard';
import { rememberDashboardSearch } from '../utils/dashboardReturn';
import { todayInDouala } from '../utils/date';
import { AlertIcon, ArrowInIcon, ArrowOutIcon, BanknoteIcon, ContainerIcon, DocumentIcon, RefreshIcon, UsersIcon } from '../components/icons';
import ActivityFeed from '../components/dashboard/ActivityFeed';
import AlertCenter from '../components/dashboard/AlertCenter';
import BillingPanel from '../components/dashboard/BillingPanel';
import BookingStatusPanel from '../components/dashboard/BookingStatusPanel';
import KpiTile, { Delta } from '../components/dashboard/KpiTile';
import MovementsChart from '../components/dashboard/MovementsChart';
import Panel, { FOCUS_RING, PanelUnavailable, SkeletonRows } from '../components/dashboard/Panel';
import PeriodControl from '../components/dashboard/PeriodControl';
import QuickActions from '../components/dashboard/QuickActions';
import QuickSearch from '../components/dashboard/QuickSearch';
import TopClients from '../components/dashboard/TopClients';
import YardPanel from '../components/dashboard/YardPanel';
import Zone from '../components/dashboard/Zone';

// Vue selon le rôle (rôles existants, aucun nouveau) : la direction lit d'abord la situation et
// la facturation ; l'exploitation enchaîne priorités et activité récente. Le contenu est le même,
// filtré par les droits côté serveur ; seul l'ordre des zones (et des blocs des opérations) change.
const VIEWS = { admin: 'direction', supervisor: 'direction', operator: 'operations', viewer: 'readonly' };
const ZONE_ORDER = {
  direction: ['priorities', 'billing', 'operations'],
  operations: ['priorities', 'operations', 'billing'],
  readonly: ['priorities', 'billing', 'operations'],
};
const OPERATIONS_ORDER = {
  direction: ['trends', 'clients', 'activity'],
  operations: ['activity', 'trends', 'clients'],
  readonly: ['trends', 'clients', 'activity'],
};

const timeFormat = () => new Intl.DateTimeFormat(currentLocale(), { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' });

/** Phrase de situation : ce qui demande une action, ou que tout est à jour. */
function situation(alerts, t) {
  if (!alerts) return null;
  const count = (key) => alerts.alerts.find((alert) => alert.key === key)?.count ?? 0;
  const parts = [
    count('bookings_en_retard') > 0 && t('summary.late', { count: count('bookings_en_retard') }),
    count('bookings_echeance_proche') > 0 && t('summary.dueSoon', { count: count('bookings_echeance_proche') }),
    count('sorties_a_finaliser') > 0 && t('summary.pendingExits', { count: count('sorties_a_finaliser') }),
    count('factures_impayees') > 0 && t('summary.unpaid', { count: count('factures_impayees') }),
  ].filter(Boolean);
  if (parts.length === 0) return alerts.unavailable.length > 0 ? null : t('summary.allClear');
  return t('summary.attention', { items: new Intl.ListFormat(currentLocale(), { type: 'conjunction' }).format(parts) });
}

export default function Dashboard() {
  const { t } = useTranslation('dashboard');
  const { user, can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayInDouala();
  const period = readPeriod(searchParams, today);
  const { overview, alerts, activity, refresh, refreshing, prefetch } = useDashboard(period);
  const [announcement, setAnnouncement] = useState('');

  const view = VIEWS[user?.role] ?? 'readonly';
  const data = overview.data;
  // Données de la période demandée seulement (pendant un changement de période, l'ancienne reste
  // affichée, atténuée, jamais présentée comme la nouvelle).
  const updating = overview.isPlaceholderData;
  const loading = overview.isPending;
  const overviewError = overview.isError && !data ? overview.error : null;
  const block = (key) => (data ? data[key] : undefined);
  const blockError = (key) => overviewError ?? (data && data[key] === null ? new Error(t('states.unavailable')) : null);
  const bookings = block('bookings');
  const containers = block('containers');
  const movements = block('movements');
  const clients = block('clients');
  const billing = block('facturation');
  const showBilling = can('billing:read');
  const days = data?.period.days ?? period.days;
  const lastUpdated = data?.last_updated ? timeFormat().format(new Date(data.last_updated)) : null;
  const summary = situation(alerts.data, t);

  // Rappel de la période sur chaque zone qu'elle gouverne (les priorités sont « à ce jour »).
  const zonePeriod =
    period.preset === CUSTOM_PRESET
      ? t('period.range', { from: formatLongDate(period.date_from), to: formatLongDate(period.date_to) })
      : t(`zones.presets.${period.preset}`);

  const changePeriod = (preset, dates) => setSearchParams(periodSearch(preset, dates), { replace: true });
  // Le retour au tableau de bord (fil d'Ariane, menu, « G puis D ») rouvre cette période.
  const search = searchParams.toString();
  useEffect(() => rememberDashboardSearch(search), [search]);

  const onRefresh = async () => {
    await refresh();
    setAnnouncement(t('refresh.done', { time: timeFormat().format(new Date()) }));
  };
  useEffect(() => {
    if (!announcement) return undefined;
    const timer = setTimeout(() => setAnnouncement(''), 5000);
    return () => clearTimeout(timer);
  }, [announcement]);

  const kpiState = (value) => ({ loading, unavailable: !loading && (value === null || value === undefined) });

  const operationsBlocks = {
    trends: (
      <div key="trends" className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <Panel
            title={t('chart.title')}
            description={t('chart.description', {
              unit: t(`chart.unitsPer.${movements?.series.unit ?? 'day'}`),
              from: formatLongDate(data?.period.date_from ?? period.date_from),
              to: formatLongDate(data?.period.date_to ?? period.date_to),
            })}
          >
            {loading ? (
              <SkeletonRows rows={5} />
            ) : blockError('movements') ? (
              <PanelUnavailable message={blockError('movements').message} onRetry={onRefresh} retrying={refreshing} />
            ) : (
              <>
                <MovementsChart series={movements.series} />
                <p className="mt-3 text-xs text-slate-500">
                  {t('chart.cancellations', { count: movements.annulations.current })}
                </p>
              </>
            )}
          </Panel>
        </div>
        <YardPanel containers={containers} dwell={movements?.sejour_sorties} loading={loading} error={blockError('containers')} onRetry={onRefresh} retrying={refreshing} />
      </div>
    ),
    clients: <TopClients key="clients" clients={clients} days={days} loading={loading} error={blockError('clients')} onRetry={onRefresh} retrying={refreshing} />,
    activity: <ActivityFeed key="activity" query={activity} onRetry={onRefresh} retrying={refreshing} />,
  };

  // Trois espaces métier (h2), chacun avec ses blocs (h3) : on sait toujours ce qu'on lit.
  const zones = {
    priorities: (
      <Zone key="priorities" id="priorities" title={t('zones.priorities.title')} description={t('zones.priorities.description')} icon={<AlertIcon className="h-5 w-5" />} tone="red">
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <AlertCenter query={alerts} onRetry={onRefresh} retrying={refreshing} />
          </div>
          <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:flex xl:flex-col">
            <QuickActions />
            <BookingStatusPanel bookings={bookings} days={days} loading={loading} error={blockError('bookings')} onRetry={onRefresh} retrying={refreshing} />
          </div>
        </div>
      </Zone>
    ),
    operations: (
      <Zone
        key="operations"
        id="operations"
        title={t('zones.operations.title')}
        description={t('zones.operations.description')}
        icon={<ContainerIcon className="h-5 w-5" />}
        tone="teal"
        period={zonePeriod}
        periodLabel={t('zones.periodLabel')}
      >
        {OPERATIONS_ORDER[view].map((key) => operationsBlocks[key])}
      </Zone>
    ),
    // Facturation : présente seulement pour qui la lit (le serveur n'envoie pas le bloc aux autres).
    billing: showBilling ? (
      <Zone
        key="billing"
        id="billing"
        title={t('zones.billing.title')}
        description={t('zones.billing.description')}
        icon={<BanknoteIcon className="h-5 w-5" />}
        tone="violet"
        period={zonePeriod}
        periodLabel={t('zones.periodLabel')}
      >
        <BillingPanel billing={billing} period={data?.period ?? period} loading={loading} error={blockError('facturation')} onRetry={onRefresh} retrying={refreshing} />
      </Zone>
    ) : null,
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-balance text-slate-900">{t('title')}</h1>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{t(`views.${view}`)}</span>
            </div>
            <p className="mt-1 min-h-6 text-base text-pretty text-slate-700" aria-live="polite">
              {alerts.isPending ? <span className="text-slate-500">{t('summary.loading')}</span> : summary}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
            >
              <RefreshIcon className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
              {refreshing ? t('refresh.running') : t('refresh.action')}
            </button>
            <p className="min-h-4 text-xs text-slate-500" aria-live="polite">
              {announcement || (lastUpdated ? t('refresh.updatedAt', { time: lastUpdated }) : '')}
            </p>
          </div>
        </div>

        {/* Barre de période : le choix actif et les dates qu'il couvre, lus d'un seul coup d'œil. */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-start lg:justify-between">
          <PeriodControl
            key={`${period.preset}:${period.date_from}:${period.date_to}`}
            period={period}
            today={today}
            onChange={changePeriod}
            onPreview={(preset) => prefetch(readPeriod(new URLSearchParams(periodSearch(preset)), today))}
          />
          <p className="text-sm text-pretty lg:pt-2.5 lg:text-right">
            <span className="font-medium text-slate-900">{t('period.range', { from: formatLongDate(period.date_from), to: formatLongDate(period.date_to) })}</span>
            <span className="block text-slate-600">{t('period.comparedWith', { count: period.days })}</span>
          </p>
        </div>

        <div className="max-w-2xl">
          <QuickSearch />
        </div>
      </header>

      <section aria-label={t('kpis.label')} aria-busy={updating || undefined} className={`transition-opacity ${updating ? 'opacity-60' : ''}`}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile
            label={t('kpis.late')}
            value={bookings?.par_statut.retard}
            hint={bookings ? t('kpis.lateHint', { count: bookings.conteneurs_en_retard }) : undefined}
            icon={<AlertIcon className="h-5 w-5" />}
            tone="red"
            emphasis={(bookings?.par_statut.retard ?? 0) > 0}
            to="/bookings?status=retard"
            {...kpiState(bookings)}
          />
          <KpiTile
            label={t('kpis.active')}
            value={bookings?.actifs}
            hint={
              bookings
                ? t('kpis.activeHint', {
                    en_cours: formatNumber(bookings.par_statut.en_cours),
                    en_attente: formatNumber(bookings.par_statut.en_attente),
                    retard: formatNumber(bookings.par_statut.retard),
                  })
                : undefined
            }
            icon={<DocumentIcon className="h-5 w-5" />}
            tone="blue"
            to="/bookings"
            {...kpiState(bookings)}
          />
          <KpiTile
            label={t('kpis.onYard')}
            value={containers?.sur_parc.total}
            hint={
              containers?.sur_parc.sejour_moyen_jours != null
                ? t('kpis.onYardHint', { days: formatNumber(containers.sur_parc.sejour_moyen_jours, { maximumFractionDigits: 1 }) })
                : undefined
            }
            icon={<ContainerIcon className="h-5 w-5" />}
            tone="teal"
            to="/containers?movement=IN"
            {...kpiState(containers)}
          />
          <KpiTile
            label={t('kpis.arrivals')}
            value={movements?.entrees.current}
            hint={t('kpis.inPeriod')}
            icon={<ArrowInIcon className="h-5 w-5" />}
            tone="blue"
            delta={movements ? <Delta pair={movements.entrees} days={days} /> : null}
            {...kpiState(movements)}
          />
          <KpiTile
            label={t('kpis.exits')}
            value={movements?.sorties.current}
            hint={t('kpis.inPeriod')}
            icon={<ArrowOutIcon className="h-5 w-5" />}
            tone="violet"
            delta={movements ? <Delta pair={movements.sorties} goodWhen="up" days={days} /> : null}
            {...kpiState(movements)}
          />
          <KpiTile
            label={t('kpis.activeClients')}
            value={clients?.actifs.current}
            hint={clients ? t('kpis.activeClientsHint', { total: formatNumber(clients.total) }) : undefined}
            icon={<UsersIcon className="h-5 w-5" />}
            tone="slate"
            to="/clients"
            delta={clients ? <Delta pair={clients.actifs} goodWhen="up" days={days} /> : null}
            {...kpiState(clients)}
          />
        </div>
        {overviewError && (
          <div className="mt-3">
            <PanelUnavailable message={overviewError.message} onRetry={onRefresh} retrying={refreshing} />
          </div>
        )}
      </section>

      {ZONE_ORDER[view].map((key) => zones[key])}

      <footer className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-pretty text-slate-600">
        <p className="font-medium text-slate-700">{t('method.title')}</p>
        <p className="mt-1">{t('method.observed')}</p>
        <p className="mt-1">{t('method.forecasts')}</p>
      </footer>
    </div>
  );
}
