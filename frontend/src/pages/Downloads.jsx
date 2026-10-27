import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { downloadExport, useDeleteExport, useExports, useRefreshExport, useRenameExport } from '../hooks/useExports';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { currentLocale } from '../i18n/format';
import { readPagination } from '../utils/listParams';
import { formatDateTime } from '../utils/date';
import { EXPIRY_WARNING_DAYS, EXPORT_FORMAT_VALUES, EXPORT_MODULES, daysLeft, formatSize } from '../utils/exports';
import DownloadFilters from '../components/DownloadFilters';
import DownloadViews from '../components/DownloadViews';
import ProfilePage from '../components/profile/ProfilePage';
import ConfirmDialog from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import { DocumentIcon, DownloadIcon, PencilIcon, RefreshIcon, SpreadsheetIcon, TrashIcon } from '../components/icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
const NAME_MAX = 120;

/**
 * Filtres de l'URL, nettoyés : seuls ceux des cartes (format, « expire bientôt ») et la recherche sont lus ;
 * un format inconnu est ignoré, jamais envoyé au serveur ; la recherche est rognée et bornée.
 */
function readFilters(searchParams) {
  const format = searchParams.get('format');
  const search = (searchParams.get('search') ?? '').trim().slice(0, 100);
  const expiring = ['1', 'true'].includes(searchParams.get('expiring'));
  return {
    ...(EXPORT_FORMAT_VALUES.includes(format) ? { format } : {}),
    ...(search ? { search } : {}),
    ...(expiring ? { expiring: true } : {}),
    ...readPagination(searchParams),
  };
}

function FormatBadge({ format }) {
  const { t } = useTranslation('downloads');
  const Icon = format === 'pdf' ? DocumentIcon : SpreadsheetIcon;
  const tone = format === 'pdf' ? 'bg-red-50 text-red-800 ring-red-600/20' : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}>
      <Icon className="h-3.5 w-3.5" />
      {t(`formats.${format}`)}
    </span>
  );
}

function Expiry({ expiresAt }) {
  const { t } = useTranslation('downloads');
  const left = daysLeft(expiresAt);
  if (left === null) return null;
  const soon = left <= EXPIRY_WARNING_DAYS;
  return (
    <span className={soon ? 'font-medium text-amber-800' : 'text-slate-600'}>
      {left === 0 ? t('expiry.today') : t('expiry.days', { count: left })}
    </span>
  );
}

/** Fenêtre « Renommer » : nom de 1 à 120 caractères ; le nom choisi n'est plus recalculé. */
function RenameDialog({ target, onClose }) {
  const { t } = useTranslation('downloads');
  const { showToast } = useToast();
  const rename = useRenameExport();
  const [name, setName] = useState(target?.name ?? '');
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();

  const submit = (event) => {
    event.preventDefault();
    const value = name.trim();
    if (!value) return setError(t('rename.required'));
    if (value.length > NAME_MAX) return setError(t('rename.tooLong', { max: NAME_MAX }));
    setError(null);
    return rename.mutate(
      { id: target.id, name: value },
      {
        onSuccess: () => {
          showToast(t('rename.done'));
          onClose();
        },
        onError: (err) => setError(err.message),
      }
    );
  };

  return (
    <Modal open={Boolean(target)} title={t('rename.title')} onClose={onClose} busy={rename.isPending} initialFocusRef={inputRef}>
      <form onSubmit={submit} noValidate>
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-700">
          {t('rename.label')}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          value={name}
          maxLength={NAME_MAX + 20}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          className={`mt-1 min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 sm:text-sm ${error ? 'border-red-400' : 'border-slate-300'} ${FOCUS_RING}`}
        />
        <p id={hintId} className="mt-1 text-xs text-slate-500">
          {t('rename.hint')}
        </p>
        {error && (
          <p id={errorId} role="alert" className="mt-1 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={rename.isPending} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
            {t('actions.cancel')}
          </button>
          <button
            type="submit"
            disabled={rename.isPending}
            className={`min-h-11 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
          >
            {rename.isPending ? t('rename.saving') : t('rename.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** « Mes téléchargements » : les exports du compte, conservés 90 jours. */
export default function Downloads() {
  const { t } = useTranslation('downloads');
  const { can } = useAuth();
  const { showToast } = useToast();
  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const { data, isLoading, isFetching, isError, error, refetch } = useExports(filters);
  const refreshExport = useRefreshExport();
  const deleteExport = useDeleteExport();
  const [busy, setBusy] = useState({});
  const [renameTarget, setRenameTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);

  const exports = data?.exports ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });
  const readableModules = EXPORT_MODULES.filter((entry) => can(entry.permission));
  const sizeUnits = { kilo: t('size.kilo'), mega: t('size.mega'), locale: currentLocale() };

  const mark = (id, action) => setBusy((current) => ({ ...current, [id]: action }));
  const unmark = (id) =>
    setBusy((current) => {
      const { [id]: _done, ...rest } = current;
      return rest;
    });

  const download = useCallback(
    async (row) => {
      mark(row.id, 'download');
      try {
        await downloadExport(row);
      } catch (err) {
        showToast(err.message || t('errors.download'), 'error');
      } finally {
        unmark(row.id);
      }
    },
    [showToast, t]
  );

  const refresh = (row) => {
    mark(row.id, 'refresh');
    refreshExport.mutate(row.id, {
      onSuccess: (updated) => showToast(t('refresh.done', { name: updated.name })),
      onError: (err) => showToast(err.message || t('errors.refresh'), 'error'),
      onSettled: () => unmark(row.id),
    });
  };

  const confirmDelete = () => {
    deleteExport.mutate(deleteTarget.id, {
      onSuccess: () => {
        showToast(t('delete.done', { name: deleteTarget.name }));
        setDeleteTarget(null);
      },
      onError: (err) => setDeleteError(err.message || t('errors.delete')),
    });
  };

  useEffect(() => {
    if (!deleteTarget) setDeleteError(null);
  }, [deleteTarget]);

  // Action impossible, dite avant l'essai : module plus accessible, ou autre action en cours.
  const reasonFor = (row) => (row.available ? (busy[row.id] ? t('actions.busy') : undefined) : t('actions.unavailable'));
  const moduleName = (module) => t(`modules.${module}`);
  const filtersText = (row) => (row.filters_text?.length ? row.filters_text.join(' · ') : t('list.noFilter'));

  const actionsFor = (row, variant) => {
    const reason = reasonFor(row);
    const items = [
      { key: 'download', tone: 'view', icon: DownloadIcon, onClick: () => download(row), reason },
      { key: 'refresh', tone: 'assign', icon: RefreshIcon, onClick: () => refresh(row), reason },
      { key: 'rename', tone: 'edit', icon: PencilIcon, onClick: () => setRenameTarget(row), reason: busy[row.id] ? t('actions.busy') : undefined },
      { key: 'delete', tone: 'danger', icon: TrashIcon, onClick: () => setDeleteTarget(row), reason: busy[row.id] ? t('actions.busy') : undefined },
    ];
    return items.map(({ key, tone, icon: Icon, onClick, reason: itemReason }) => {
      const spinning = busy[row.id] === key;
      const iconNode = <Icon className={`h-4 w-4 ${spinning ? 'motion-safe:animate-spin' : ''}`} />;
      const label = t(`actions.${key}Label`, { name: row.name });
      if (variant === 'icon') {
        return (
          <IconAction key={key} onClick={onClick} tone={tone} label={label} title={t(`actions.${key}`)} disabledReason={itemReason}>
            {iconNode}
          </IconAction>
        );
      }
      return itemReason ? (
        <button
          key={key}
          type="button"
          aria-disabled="true"
          aria-label={`${label} : ${itemReason}`}
          title={itemReason}
          className="inline-flex min-h-11 min-w-11 flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-400"
        >
          {iconNode}
          <span className="hidden min-[375px]:inline">{t(`actions.${key}`)}</span>
        </button>
      ) : (
        <CardAction key={key} onClick={onClick} tone={tone} label={label} text={t(`actions.${key}`)} icon={iconNode} />
      );
    });
  };

  const hasFilter = Boolean(filters.format || filters.search || filters.expiring);
  // Une carte = une vue : elle remplace le format et « expire bientôt » ensemble, la recherche reste.
  const selectView = (view) =>
    updateParams({ format: EXPORT_FORMAT_VALUES.includes(view) ? view : '', expiring: view === 'expiring' ? true : '', page: 1 });

  return (
    <ProfilePage
      title={t('title')}
      width="7xl"
      intro={
        <span aria-live="polite">
          {isLoading ? (
            <span className="inline-block h-4 w-40 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
          ) : (
            <>
              <span className="font-medium text-slate-700 tabular-nums">{t('count', { count: pagination.total })}</span>
              {' · '}
              {t('subtitle')}
            </>
          )}
        </span>
      }
    >
      <DownloadViews counts={data?.facets?.views} filters={filters} onSelect={selectView} />

      <div className="mt-5">
        <DownloadFilters filters={filters} total={pagination.total} onChange={handleFilterChange} />
      </div>

      <section className="mt-4" aria-busy={isFetching || undefined}>
        {isLoading ? (
          <div className="space-y-2" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-16 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p>{error?.message || t('errors.load')}</p>
            <button type="button" onClick={() => refetch()} className={`mt-3 min-h-11 rounded-lg border border-red-300 bg-white px-4 font-medium ${FOCUS_RING}`}>
              {t('actions.retry')}
            </button>
          </div>
        ) : exports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
            <DownloadIcon className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">{hasFilter ? t('empty.filteredTitle') : t('empty.title')}</h2>
            <p className="mx-auto mt-1 max-w-xl text-sm text-pretty text-slate-600">{hasFilter ? t('empty.filtered') : t('empty.text')}</p>
            {hasFilter ? (
              <button type="button" onClick={resetFilters} className={`mt-4 min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
                {t('filter.reset')}
              </button>
            ) : (
              <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {readableModules.map((entry) => (
                  <li key={entry.module}>
                    <Link to={entry.path} className={`inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
                      {moduleName(entry.module)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            {/* Grand écran : tableau (à partir de 1440 px, le menu du profil prenant de la place). */}
            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm min-[90rem]:block">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{t('list.caption')}</caption>
                <thead className="bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      {t('list.name')}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      {t('list.filters')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      {t('list.rows')}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      {t('list.generated')}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      {t('list.expiry')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">{t('list.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exports.map((row) => (
                    <tr key={row.id} className="align-top">
                      <th scope="row" className="px-4 py-3 font-normal">
                        <span className="block font-medium break-words text-slate-900">{row.name}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <FormatBadge format={row.format} />
                          {moduleName(row.module)}
                          {!row.available && <span className="font-medium text-amber-800">{t('actions.unavailable')}</span>}
                        </span>
                      </th>
                      <td className="max-w-xs px-4 py-3 text-slate-600">{filtersText(row)}</td>
                      <td className="px-4 py-3 text-right text-slate-800 tabular-nums">{new Intl.NumberFormat(currentLocale()).format(row.row_count)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                        {formatDateTime(row.generated_at)}
                        <span className="block text-xs text-slate-500">{formatSize(row.size_bytes, sizeUnits)}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Expiry expiresAt={row.expires_at} />
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex justify-end gap-1">{actionsFor(row, 'icon')}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile et tablette : cartes. */}
            <ul className="space-y-3 min-[90rem]:hidden" aria-label={t('list.caption')}>
              {exports.map((row) => (
                <li key={row.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="font-medium break-words text-slate-900">{row.name}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <FormatBadge format={row.format} />
                    {moduleName(row.module)}
                    {!row.available && <span className="font-medium text-amber-800">{t('actions.unavailable')}</span>}
                  </p>
                  <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">{t('list.filters')}</dt>
                      <dd className="text-slate-700">{filtersText(row)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">{t('list.generated')}</dt>
                      <dd className="text-slate-700">
                        {formatDateTime(row.generated_at)} · {formatSize(row.size_bytes, sizeUnits)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">{t('list.rowsAndExpiry')}</dt>
                      <dd>
                        <span className="text-slate-700 tabular-nums">{t('list.rowCount', { count: row.row_count })}</span> · <Expiry expiresAt={row.expires_at} />
                      </dd>
                    </div>
                  </dl>
                  {/* Quatre actions : deux par ligne sur mobile, toutes sur une ligne au-delà. */}
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex lg:grid xl:flex">{actionsFor(row, 'card')}</div>
                </li>
              ))}
            </ul>

            <div className="mt-4">
              <Pagination
                page={pagination.page}
                limit={pagination.limit}
                total={pagination.total}
                onPageChange={(page) => updateParams({ page })}
                onLimitChange={(limit) => updateParams({ limit, page: 1 })}
              />
            </div>
          </>
        )}
      </section>

      {renameTarget && <RenameDialog key={renameTarget.id} target={renameTarget} onClose={() => setRenameTarget(null)} />}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('delete.title')}
        message={deleteTarget ? t('delete.message', { name: deleteTarget.name }) : ''}
        confirmLabel={t('delete.confirm')}
        cancelLabel={t('actions.cancel')}
        loadingLabel={t('delete.loading')}
        loading={deleteExport.isPending}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </ProfilePage>
  );
}
