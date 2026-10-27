import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../hooks/useBilling';
import { formatLongDate } from '../i18n/format';
import { ListError, SECONDARY_BUTTON } from '../components/billing/billingUi';
import { SettingDialog, SettingHistoryDialog } from '../components/billing/SettingDialogs';
import { formatPercent, summarizeSetting } from '../components/billing/settingFormat';
import { AlertIcon, BanknoteIcon, BellIcon, BuildingIcon, CalendarIcon, ClockIcon, InfoIcon, LockIcon, PencilIcon } from '../components/icons';
import { bpToPercent } from '../utils/billing';

const SECTIONS = [
  { key: 'vat', titleKey: 'settings.vat.title', Icon: BanknoteIcon },
  { key: 'alert_thresholds', titleKey: 'settings.thresholds.title', Icon: BellIcon },
  { key: 'legal_identity', titleKey: 'settings.identity.title', Icon: BuildingIcon },
  { key: 'billing_start_date', titleKey: 'settings.start.title', Icon: CalendarIcon },
];
const IDENTITY_ROWS = ['company_name', 'legal_form', 'niu', 'rccm', 'address', 'city', 'phone', 'email', 'bank_name', 'bank_account', 'invoice_footer'];
// Icône seule sous 640 px : 44 × 44 px au moins, comme toutes les cibles de l'application.
const SMALL_BUTTON = `${SECONDARY_BUTTON.replace('px-4', 'px-3')} min-w-11`;

/** Paramètres de facturation : lus par les responsables, versionnés par l'admin (une version datée par changement). */
export default function BillingSettings() {
  const { t } = useTranslation('billing');
  const { can } = useAuth();
  const canUpdate = can('settings:update');
  const { data, isLoading, isError, error, refetch } = useSettings();
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);

  const title = (key) => t(SECTIONS.find((section) => section.key === key).titleKey);
  const identity = data?.legal_identity?.value;
  const start = data?.billing_start_date;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('settings.subtitle')}</p>
      </header>

      {isError ? (
        <div className="mt-6">
          <ListError message={error?.message} onRetry={() => refetch()} />
        </div>
      ) : isLoading || !data ? (
        <SettingsSkeleton label={t('settings.loading')} />
      ) : (
        <>
          <div className="mt-6 space-y-3">
            {identity?.is_example && (
              <div role="status" className="flex flex-col gap-3 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex gap-3">
                  <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-amber-900">{t('settings.exampleBanner.title')}</p>
                    <p className="mt-0.5 text-sm text-amber-900">{t('settings.exampleBanner.text')}</p>
                  </div>
                </div>
                {canUpdate && (
                  <button type="button" onClick={() => setEditing('legal_identity')} className={`${SECONDARY_BUTTON} shrink-0 bg-white`}>
                    {t('settings.exampleBanner.action')}
                  </button>
                )}
              </div>
            )}
            {start && !start.started ? (
              <div className="flex gap-3 rounded-xl bg-sky-50 p-4 ring-1 ring-sky-200">
                <InfoIcon className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-sky-900">{t('settings.testMode.title', { date: formatLongDate(start.value.date) })}</p>
                  <p className="mt-0.5 text-sm text-sky-900">{t('settings.testMode.text')}</p>
                </div>
              </div>
            ) : (
              start && <p className="text-sm text-emerald-800">{t('settings.live', { date: formatLongDate(start.value.date) })}</p>
            )}
            {!canUpdate && (
              <p className="flex items-center gap-2 text-sm text-slate-600">
                <LockIcon className="h-4 w-4" aria-hidden="true" />
                {t('settings.readOnly')}
              </p>
            )}
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {SECTIONS.map(({ key, titleKey, Icon }) => {
              const entry = data[key];
              if (!entry) return null;
              const headingId = `reglage-${key}`;
              const editable = canUpdate && !(key === 'billing_start_date' && entry.started);
              return (
                <section
                  key={key}
                  aria-labelledby={headingId}
                  className={`flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm ${key === 'legal_identity' ? 'lg:row-span-2' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold text-slate-900">
                      <Icon className="h-5 w-5 text-slate-500" aria-hidden="true" />
                      {t(titleKey)}
                      {key === 'legal_identity' && entry.value.is_example && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
                          {t('settings.identity.example')}
                        </span>
                      )}
                    </h2>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setHistory(key)}
                        aria-label={t('settings.history.title', { name: t(titleKey) })}
                        className={SMALL_BUTTON}
                      >
                        <ClockIcon className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">{t('actions.history')}</span>
                      </button>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => setEditing(key)}
                          aria-label={t('settings.dialog.title', { name: t(titleKey) })}
                          className={SMALL_BUTTON}
                        >
                          <PencilIcon className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">{t('actions.edit')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex-1 px-5 py-4">
                    <SectionBody settingKey={key} entry={entry} />
                  </div>
                  <footer className="space-y-1 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                    <p>{t('settings.since', { date: formatLongDate(entry.effective_from) })}</p>
                    {entry.upcoming && (
                      <p className="font-medium text-sky-800">
                        {t('settings.upcomingLabel')} · {t('settings.upcoming', { date: formatLongDate(entry.upcoming.effective_from), value: upcomingValue(key, entry.upcoming) })}
                      </p>
                    )}
                  </footer>
                </section>
              );
            })}
          </div>

          <SettingDialog
            open={Boolean(editing)}
            settingKey={editing}
            entry={editing ? data[editing] : null}
            today={data.today}
            title={editing ? t('settings.dialog.title', { name: title(editing) }) : ''}
            onClose={() => setEditing(null)}
          />
          <SettingHistoryDialog
            open={Boolean(history)}
            settingKey={history}
            today={data.today}
            title={history ? t('settings.history.title', { name: title(history) }) : ''}
            onClose={() => setHistory(null)}
          />
        </>
      )}
    </div>
  );
}

// Changement programmé : le taux appliqué pour la TVA, le résumé pour les autres paramètres.
function upcomingValue(key, upcoming) {
  return key === 'vat' ? formatPercent(upcoming.effective_rate) : summarizeSetting(key, upcoming.value);
}

function SectionBody({ settingKey, entry }) {
  const { t } = useTranslation('billing');
  const { value } = entry;

  if (settingKey === 'vat') {
    return (
      <div>
        <p className="text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{formatPercent(entry.effective_rate)}</p>
        <p className="mt-1 text-sm text-slate-600">
          {t('settings.vat.breakdown', {
            base: formatPercent(bpToPercent(value.base_rate_bp)),
            additional: formatPercent(value.additional_pct),
          })}
        </p>
      </div>
    );
  }

  if (settingKey === 'alert_thresholds') {
    return (
      <dl className="divide-y divide-slate-100">
        {['unpaid_days', 'missing_receipt_days', 'caution_days'].map((field) => (
          <div key={field} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
            <dt className="text-sm text-slate-600">{t(`settings.thresholds.${field}`)}</dt>
            <dd className="text-sm font-semibold tabular-nums text-slate-900">{t('settings.thresholds.days', { count: value[field] })}</dd>
          </div>
        ))}
      </dl>
    );
  }

  if (settingKey === 'legal_identity') {
    return (
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {IDENTITY_ROWS.map((field) => (
          <div key={field} className={field === 'invoice_footer' || field === 'address' ? 'sm:col-span-2' : ''}>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{t(`settings.identity.${field}`)}</dt>
            <dd className={`mt-0.5 text-sm wrap-break-word ${['niu', 'rccm', 'bank_account'].includes(field) ? 'font-mono' : ''} ${value[field] ? 'text-slate-900' : 'text-slate-500'}`}>
              {value[field] || t('common.noValue')}
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div>
      <p className="text-2xl font-semibold tracking-tight text-slate-900">{formatLongDate(value.date)}</p>
      <p className="mt-2">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
            entry.started ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20' : 'bg-sky-50 text-sky-800 ring-sky-600/20'
          }`}
        >
          {t(entry.started ? 'settings.start.live' : 'settings.start.testMode')}
        </span>
      </p>
      <p className="mt-2 text-sm text-slate-600">{entry.started ? t('settings.start.locked') : t('settings.start.hint')}</p>
    </div>
  );
}

function SettingsSkeleton({ label }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="mt-6">
      <span className="sr-only">{label}…</span>
      <div className="h-16 motion-safe:animate-pulse rounded-xl bg-slate-100" aria-hidden="true" />
      <div className="mt-6 grid gap-4 lg:grid-cols-2" aria-hidden="true">
        {[0, 1, 2, 3].map((card) => (
          <div key={card} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="h-5 w-1/3 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="mt-4 h-8 w-1/2 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="mt-3 h-4 w-2/3 motion-safe:animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
