import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useBillingItems, useDeleteBillingItem } from '../hooks/useBilling';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import FilterCards, { CARD_ICON } from '../components/billing/FilterCards';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import BillingItemDialog from '../components/billing/BillingItemDialog';
import { ActiveBadge, CodeChip, FetchingBar, ListError, ListSkeleton, NatureBadge, PRIMARY_BUTTON } from '../components/billing/billingUi';
import { BanknoteIcon, BriefcaseIcon, LockIcon, PencilIcon, PlusIcon, ShieldIcon, TagIcon, TrashIcon } from '../components/icons';
import { formatAmount } from '../i18n/format';
import { PAGE_SIZES, readPagination, readText } from '../utils/listParams';
import { NATURES } from '../utils/billing';

/** Filtres de l'URL, nettoyés : une adresse modifiée à la main ne provoque jamais un 400. */
function readFilters(searchParams) {
  const filters = {};
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  const nature = searchParams.get('nature');
  if (NATURES.includes(nature)) filters.nature = nature;
  const active = searchParams.get('active');
  if (active === 'true' || active === 'false') filters.active = active;
  return { ...filters, ...readPagination(searchParams) };
}

function UsedBadge() {
  const { t } = useTranslation('billing');
  return (
    <span title={t('items.usedHint')} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/20">
      <LockIcon className="h-3 w-3" aria-hidden="true" />
      {t('status.used')}
    </span>
  );
}

/** Catalogue des libellés : lecture pour tous ; création, modification et suppression par l'admin. */
export default function BillingItems() {
  const { t } = useTranslation('billing');
  const { can } = useAuth();
  const canCreate = can('billing_items:create');
  const canUpdate = can('billing_items:update');
  const canDelete = can('billing_items:delete');
  const { showToast } = useToast();

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.search || filters.nature || filters.active);
  const { data, isLoading, isFetching, isError, error, refetch } = useBillingItems(filters);
  const remove = useDeleteBillingItem();

  const rows = data?.billing_items ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const [dialog, setDialog] = useState({ open: false, item: null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const openCreate = () => setDialog({ open: true, item: null });
  const closeDialog = useCallback(() => setDialog({ open: false, item: null }), []);

  function confirmDelete() {
    const target = deleteTarget;
    setDeleteError(null);
    remove.mutate(target.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(t('items.deleted', { label: target.label }));
      },
      onError: (err) => setDeleteError(err.message),
    });
  }

  const askDelete = (item) => {
    setDeleteError(null);
    setDeleteTarget(item);
  };

  const filterFields = [
    { key: 'search', label: t('filters.search'), type: 'text', placeholder: t('items.searchPlaceholder'), grow: true },
    {
      key: 'nature',
      label: t('filters.nature'),
      type: 'select',
      placeholder: t('filters.allNatures'),
      options: NATURES.map((nature) => ({ value: nature, label: t(`natures.${nature}`) })),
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

  const natureCards = [
    { value: '', label: t('items.cards.all'), tone: 'slate', icon: <TagIcon className={CARD_ICON} /> },
    { value: 'prestation', label: t('items.cards.prestation'), tone: 'sky', icon: <BriefcaseIcon className={CARD_ICON} /> },
    { value: 'debours', label: t('items.cards.debours'), tone: 'amber', icon: <BanknoteIcon className={CARD_ICON} /> },
    { value: 'caution', label: t('items.cards.caution'), tone: 'violet', icon: <ShieldIcon className={CARD_ICON} /> },
  ];

  const receipts = (item) =>
    item.allowed_receipt_types.length === 0 ? (
      <span className="text-slate-500">{t('items.noReceipt')}</span>
    ) : (
      <ul className="flex flex-wrap gap-1">
        {item.allowed_receipt_types.map((type) => (
          <li key={type} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-xs text-slate-700 ring-1 ring-inset ring-slate-200">
            {t(`receiptTypes.${type}`)}
          </li>
        ))}
      </ul>
    );

  const price = (item) =>
    item.default_price == null ? <span className="text-slate-500">{t('items.noPrice')}</span> : <span className="tabular-nums text-slate-800">{formatAmount(item.default_price)}</span>;

  const columns = [
    {
      key: 'label',
      label: t('items.columns.label'),
      wrap: true,
      render: (item) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{item.label}</p>
          <div className="mt-1">
            <CodeChip>{item.code}</CodeChip>
          </div>
        </div>
      ),
    },
    { key: 'nature', label: t('items.columns.nature'), render: (item) => <NatureBadge nature={item.nature} /> },
    { key: 'account', label: t('items.columns.account'), render: (item) => <span className="font-mono text-sm text-slate-700">{item.account_number}</span> },
    { key: 'receipts', label: t('items.columns.receipts'), wrap: true, render: receipts },
    { key: 'price', label: t('items.columns.price'), render: price },
    {
      key: 'status',
      label: t('items.columns.status'),
      render: (item) => (
        <div className="flex flex-wrap gap-1">
          <ActiveBadge active={item.active} />
          {item.locked_at && <UsedBadge />}
        </div>
      ),
    },
  ];
  if (canUpdate || canDelete) {
    columns.push({
      key: 'actions',
      label: t('items.columns.actions'),
      render: (item) => (
        <div className="-ml-2 flex items-center gap-1">
          {canUpdate && (
            <IconAction onClick={() => setDialog({ open: true, item })} tone="edit" label={t('items.editLabel', { label: item.label })} title={t('actions.edit')}>
              <PencilIcon className="h-4 w-4" />
            </IconAction>
          )}
          {canDelete && (
            <IconAction
              onClick={() => askDelete(item)}
              tone="danger"
              label={t('items.deleteLabel', { label: item.label })}
              title={t('actions.delete')}
              disabledReason={item.locked_at ? t('items.deleteLocked') : undefined}
            >
              <TrashIcon className="h-4 w-4" />
            </IconAction>
          )}
        </div>
      ),
    });
  }

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('items.title')}</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 motion-safe:animate-pulse rounded bg-slate-200 align-middle" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{t('items.count', { count: pagination.total })}</span>
                <span className="hidden sm:inline"> · {t('items.subtitle')}</span>
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <button type="button" onClick={openCreate} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
            <PlusIcon className="h-4 w-4" />
            {t('items.new')}
          </button>
        )}
      </header>

      <div className="mt-6">
        <FilterCards
          label={t('items.cards.label')}
          cards={natureCards}
          counts={data?.counts}
          selected={filters.nature ?? ''}
          onSelect={(nature) => handleFilterChange('nature', nature)}
          loading={isLoading}
        />
      </div>

      <div className="mt-4">
        <FilterBar fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label={t('items.listLabel')} className="mt-4">
        {isError ? (
          <ListError message={error?.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <ListSkeleton label={t('items.loading')} columns={7} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('items.empty')}
            hasFilters={hasFilters}
            filteredMessage={t('items.emptyFiltered')}
            emptyMessage={t('items.emptyCreate')}
            readOnlyMessage={t('items.emptyReadOnly')}
            createLabel={t('items.createLabel')}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div data-testid="billing-items-results" aria-busy={isFetching} className="relative">
            <FetchingBar show={isFetching} />
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={rows} />
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {rows.map((item) => (
                  <li key={item.id}>
                    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
                      <h2 className="wrap-break-word font-semibold leading-snug text-slate-900">{item.label}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <CodeChip>{item.code}</CodeChip>
                        <NatureBadge nature={item.nature} />
                        <ActiveBadge active={item.active} />
                        {item.locked_at && <UsedBadge />}
                      </div>
                      <dl className="mt-4 flex-1 space-y-2 text-sm">
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('items.columns.account')}</dt>
                          <dd className="font-mono text-slate-800">{item.account_number}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('items.columns.price')}</dt>
                          <dd className="text-right">{price(item)}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">{t('items.columns.receipts')}</dt>
                          <dd className="mt-1">{receipts(item)}</dd>
                        </div>
                      </dl>
                      {(canUpdate || canDelete) && (
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <div className="grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
                            {canUpdate && (
                              <CardAction
                                onClick={() => setDialog({ open: true, item })}
                                tone="edit"
                                label={t('items.editLabel', { label: item.label })}
                                text={t('actions.edit')}
                                icon={<PencilIcon className="h-4 w-4" />}
                              />
                            )}
                            {canDelete && !item.locked_at && (
                              <CardAction
                                onClick={() => askDelete(item)}
                                tone="danger"
                                label={t('items.deleteLabel', { label: item.label })}
                                text={t('actions.delete')}
                                icon={<TrashIcon className="h-4 w-4" />}
                              />
                            )}
                          </div>
                          {canDelete && item.locked_at && <p className="mt-2 text-xs text-slate-500">{t('items.deleteLocked')}</p>}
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

      <BillingItemDialog open={dialog.open} item={dialog.item} onClose={closeDialog} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('items.deleteTitle')}
        message={deleteTarget ? t('items.deleteMessage', { label: deleteTarget.label, code: deleteTarget.code }) : ''}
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
