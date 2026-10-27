import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDeleteThirdParty, useThirdParties } from '../hooks/useBilling';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import ThirdPartyDialog from '../components/billing/ThirdPartyDialog';
import { ActiveBadge, CodeChip, FetchingBar, ListError, ListSkeleton, PRIMARY_BUTTON } from '../components/billing/billingUi';
import { BuildingIcon, PencilIcon, PlusIcon, TrashIcon } from '../components/icons';
import { PAGE_SIZES, readPagination, readText } from '../utils/listParams';
import { THIRD_PARTY_KINDS } from '../utils/billing';

/** Filtres de l'URL, nettoyés : une adresse modifiée à la main ne provoque jamais un 400. */
function readFilters(searchParams) {
  const filters = {};
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  const kind = searchParams.get('kind');
  if (THIRD_PARTY_KINDS.includes(kind)) filters.kind = kind;
  const active = searchParams.get('active');
  if (active === 'true' || active === 'false') filters.active = active;
  return { ...filters, ...readPagination(searchParams) };
}

/** Tiers payés pour le compte des clients : lecture pour tous, saisie par les responsables, suppression admin. */
export default function ThirdParties() {
  const { t } = useTranslation('billing');
  const { can } = useAuth();
  const canCreate = can('third_parties:create');
  const canUpdate = can('third_parties:update');
  const canDelete = can('third_parties:delete');
  const { showToast } = useToast();

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.search || filters.kind || filters.active);
  const { data, isLoading, isFetching, isError, error, refetch } = useThirdParties(filters);
  const remove = useDeleteThirdParty();

  const rows = data?.third_parties ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const [dialog, setDialog] = useState({ open: false, thirdParty: null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const openCreate = () => setDialog({ open: true, thirdParty: null });
  const openEdit = (thirdParty) => setDialog({ open: true, thirdParty });
  const closeDialog = useCallback(() => setDialog({ open: false, thirdParty: null }), []);

  function confirmDelete() {
    const target = deleteTarget;
    setDeleteError(null);
    remove.mutate(target.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(t('thirdParties.deleted', { name: target.name }));
      },
      onError: (err) => setDeleteError(err.message),
    });
  }

  const filterFields = [
    { key: 'search', label: t('filters.search'), type: 'text', placeholder: t('thirdParties.searchPlaceholder'), grow: true },
    {
      key: 'kind',
      label: t('filters.kind'),
      type: 'select',
      placeholder: t('filters.allKinds'),
      options: THIRD_PARTY_KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) })),
    },
    {
      key: 'active',
      label: t('filters.active'),
      type: 'select',
      placeholder: t('filters.all'),
      options: [
        { value: 'true', label: t('filters.activeOnly') },
        { value: 'false', label: t('filters.inactiveOnly') },
      ],
    },
  ];

  const actions = (row, Action) => (
    <>
      {canUpdate && (
        <Action
          onClick={() => openEdit(row)}
          tone="edit"
          label={t('thirdParties.editLabel', { name: row.name })}
          title={t('actions.edit')}
          text={t('actions.edit')}
          icon={<PencilIcon className="h-4 w-4" />}
        >
          <PencilIcon className="h-4 w-4" />
        </Action>
      )}
      {canDelete && (
        <Action
          onClick={() => {
            setDeleteError(null);
            setDeleteTarget(row);
          }}
          tone="danger"
          label={t('thirdParties.deleteLabel', { name: row.name })}
          title={t('actions.delete')}
          text={t('actions.delete')}
          icon={<TrashIcon className="h-4 w-4" />}
        >
          <TrashIcon className="h-4 w-4" />
        </Action>
      )}
    </>
  );

  const columns = [
    { key: 'code', label: t('thirdParties.columns.code'), render: (row) => <CodeChip>{row.code}</CodeChip> },
    { key: 'name', label: t('thirdParties.columns.name'), wrap: true, render: (row) => <span className="font-medium text-slate-900">{row.name}</span> },
    { key: 'kind', label: t('thirdParties.columns.kind'), render: (row) => <span className="text-slate-700">{t(`kinds.${row.kind}`)}</span> },
    {
      key: 'niu',
      label: t('thirdParties.columns.niu'),
      render: (row) => (row.niu ? <span className="font-mono text-sm text-slate-700">{row.niu}</span> : <span className="text-slate-500">{t('common.noValue')}</span>),
    },
    { key: 'status', label: t('thirdParties.columns.status'), render: (row) => <ActiveBadge active={row.active} /> },
  ];
  if (canUpdate || canDelete) {
    columns.push({
      key: 'actions',
      label: t('thirdParties.columns.actions'),
      render: (row) => <div className="-ml-2 flex items-center gap-1">{actions(row, IconAction)}</div>,
    });
  }

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('thirdParties.title')}</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 motion-safe:animate-pulse rounded bg-slate-200 align-middle" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{t('thirdParties.count', { count: pagination.total })}</span>
                <span className="hidden sm:inline"> · {t('thirdParties.subtitle')}</span>
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <button type="button" onClick={openCreate} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
            <PlusIcon className="h-4 w-4" />
            {t('thirdParties.new')}
          </button>
        )}
      </header>

      <div className="mt-6">
        <FilterBar fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label={t('thirdParties.listLabel')} className="mt-4">
        {isError ? (
          <ListError message={error?.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <ListSkeleton label={t('thirdParties.loading')} columns={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('thirdParties.empty')}
            hasFilters={hasFilters}
            filteredMessage={t('thirdParties.emptyFiltered')}
            emptyMessage={t('thirdParties.emptyCreate')}
            readOnlyMessage={t('thirdParties.emptyReadOnly')}
            createLabel={t('thirdParties.createLabel')}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div data-testid="third-parties-results" aria-busy={isFetching} className="relative">
            <FetchingBar show={isFetching} />
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={rows} />
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {rows.map((row) => (
                  <li key={row.id}>
                    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/60" aria-hidden="true">
                          <BuildingIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="wrap-break-word font-semibold leading-snug text-slate-900">{row.name}</h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <CodeChip>{row.code}</CodeChip>
                            <ActiveBadge active={row.active} />
                          </div>
                        </div>
                      </div>
                      <dl className="mt-4 flex-1 space-y-1.5 text-sm">
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('thirdParties.columns.kind')}</dt>
                          <dd className="text-right text-slate-800">{t(`kinds.${row.kind}`)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('thirdParties.columns.niu')}</dt>
                          <dd className={row.niu ? 'font-mono text-slate-800' : 'text-slate-500'}>{row.niu ?? t('thirdParties.noNiu')}</dd>
                        </div>
                      </dl>
                      {(canUpdate || canDelete) && (
                        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 [&>*:last-child:nth-child(odd)]:col-span-2">
                          {actions(row, CardAction)}
                        </div>
                      )}
                    </article>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-2">
              <Pagination
                page={pagination.page}
                limit={pagination.limit}
                total={pagination.total}
                limitOptions={PAGE_SIZES}
                onPageChange={(page) => updateParams({ page })}
                onLimitChange={(limit) => updateParams({ limit, page: 1 })}
              />
            </div>
          </div>
        )}
      </section>

      <ThirdPartyDialog open={dialog.open} thirdParty={dialog.thirdParty} onClose={closeDialog} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('thirdParties.deleteTitle')}
        message={deleteTarget ? t('thirdParties.deleteMessage', { name: deleteTarget.name, code: deleteTarget.code }) : ''}
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        loading={remove.isPending}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
