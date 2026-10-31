import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatLongDate, formatNumber } from '../../i18n/format';
import { FILES_PATH, formatAmount } from '../../utils/billing';
import { CheckCircleIcon, ChevronRightIcon, InfoIcon } from '../icons';
import GroupedBarChart from './GroupedBarChart';
import { Delta } from './KpiTile';
import Panel, { FOCUS_RING, PanelUnavailable, SkeletonRows } from './Panel';

// Créneaux 1 et 2 de la palette catégorielle validée (dataviz : ΔE daltonisme 24,7, contraste ≥ 3:1).
const SERIES = [
  { key: 'facture', bar: 'bg-[#2a78d6]' },
  { key: 'recu', bar: 'bg-[#eb6834]' },
];
const compact = (value) => formatNumber(value, { notation: 'compact' });

/** Un chiffre du bandeau : libellé (unité comprise), montant, précision, évolution ; lien éventuel. */
function Figure({ label, value, hint, delta, to }) {
  const { t } = useTranslation('dashboard');
  const body = (
    <>
      <span className="block text-sm font-medium text-slate-600">{label}</span>
      <span className="mt-1 block text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{formatNumber(value)}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      {delta && <span className="mt-1.5 block">{delta}</span>}
    </>
  );
  return (
    <li className="min-w-0 bg-white">
      {to ? (
        <Link
          to={to}
          aria-label={t('billing.figureName', { label, value: formatNumber(value) })}
          className={`group flex h-full flex-col p-4 transition hover:bg-slate-50 ${FOCUS_RING}`}
        >
          {body}
          <ChevronRightIcon className="mt-2 h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-slate-700" aria-hidden="true" />
        </Link>
      ) : (
        <div className="flex h-full flex-col p-4">{body}</div>
      )}
    </li>
  );
}

/** Clients qui doivent le plus : barre = part du reste à encaisser ; chacun ouvre ses dossiers. */
function Debtors({ debtors, total }) {
  const { t } = useTranslation('dashboard');
  if (debtors.items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-sm font-medium text-emerald-900">
        <CheckCircleIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('billing.debtors.empty')}
      </p>
    );
  }
  const more = debtors.count - debtors.items.length;
  return (
    <>
      <ul aria-label={t('billing.debtors.label')} className="space-y-3">
        {debtors.items.map((debtor) => {
          const share = total > 0 ? Math.round((debtor.balance / total) * 100) : 0;
          return (
            <li key={debtor.client_id}>
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  to={`${FILES_PATH}?client_id=${debtor.client_id}`}
                  className={`min-w-0 truncate rounded text-sm font-medium text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`}
                  title={debtor.name}
                >
                  {debtor.name}
                </Link>
                <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-slate-900 tabular-nums">{formatAmount(debtor.balance)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.max(share, 2)}%` }} />
              </div>
              <p className="mt-1 text-xs text-slate-500">{t('billing.debtors.meta', { count: debtor.files, share })}</p>
            </li>
          );
        })}
      </ul>
      {more > 0 && <p className="mt-3 text-xs text-slate-500">{t('billing.debtors.more', { count: more })}</p>}
    </>
  );
}

/**
 * Facturation sur le tableau de bord : ce qui est dû maintenant (reste à encaisser, à rembourser), le
 * facturé et le reçu de la période comparés à la précédente, leur évolution par pas, et les clients qui
 * doivent le plus. Tout vient du serveur (jamais mis en cache) ; chaque chiffre mène à sa liste.
 * @param {{ billing?: object|null, period: { date_from: string, date_to: string, days: number },
 *   loading: boolean, error: Error|null, onRetry: () => void, retrying: boolean }} props
 */
export default function BillingPanel({ billing, period, loading, error, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const delta = (pair) => (pair.previous > 0 ? <Delta pair={pair} goodWhen="up" days={period.days} /> : null);

  let content;
  if (loading) {
    content = <SkeletonRows rows={5} />;
  } else if (error || !billing) {
    content = <PanelUnavailable message={error?.message} onRetry={onRetry} retrying={retrying} />;
  } else {
    const { series } = billing;
    content = (
      <div className="flex flex-col gap-5">
        {billing.specimens > 0 && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('billing.specimens', { count: billing.specimens })}
          </p>
        )}
        <ul
          aria-label={t('billing.figuresLabel')}
          className="grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-slate-200 ring-1 ring-slate-200 sm:grid-cols-2 xl:grid-cols-4"
        >
          <Figure
            label={t('billing.toCollect')}
            value={billing.reste_a_encaisser}
            hint={t('billing.toCollectHint', { count: billing.dossiers_factures })}
            to={`${FILES_PATH}?status=facture`}
          />
          <Figure label={t('billing.toRefund')} value={billing.a_rembourser} hint={t('billing.toRefundHint')} />
          <Figure label={t('billing.invoiced')} value={billing.facture.current} hint={t('billing.invoicedHint')} delta={delta(billing.facture)} />
          <Figure label={t('billing.received')} value={billing.recu.current} hint={t('billing.receivedHint')} delta={delta(billing.recu)} />
        </ul>
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <h4 className="mb-2 text-sm font-semibold text-slate-900">{t('billing.chart.title')}</h4>
            <GroupedBarChart
              buckets={series.buckets}
              unit={series.unit}
              series={SERIES.map(({ key, bar }) => ({ key, bar, label: t(`billing.chart.series.${key}`), values: series[key] }))}
              format={(value) => formatAmount(value)}
              axisFormat={compact}
              text={{
                label: t('billing.chart.label'),
                summary: t('billing.chart.summary', {
                  facture: formatAmount(billing.facture.current),
                  recu: formatAmount(billing.recu.current),
                  unit: t(`chart.units.${series.unit}`),
                }),
                tableCaption: t('billing.chart.tableCaption'),
                empty: t('billing.chart.empty'),
              }}
            />
          </div>
          <div className="min-w-0">
            <h4 className="mb-3 text-sm font-semibold text-slate-900">{t('billing.debtors.title')}</h4>
            <Debtors debtors={billing.debiteurs} total={billing.reste_a_encaisser} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <Panel
      title={t('billing.title')}
      description={t('billing.description', { from: formatLongDate(period.date_from), to: formatLongDate(period.date_to) })}
      action={
        <Link to={FILES_PATH} className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}>
          {t('billing.openFiles')}
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      }
    >
      {content}
    </Panel>
  );
}
