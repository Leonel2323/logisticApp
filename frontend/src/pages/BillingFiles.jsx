import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useBillingFiles } from '../hooks/useBilling';
import { useClientSearch } from '../hooks/useClientSearch';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useFromHere, useHereAsReturn } from '../hooks/useReturnTo';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import ExportMenu from '../components/ExportMenu';
import FilterBar from '../components/FilterBar';
import EmptyState from '../components/EmptyState';
import FilterCards, { CARD_ICON } from '../components/billing/FilterCards';
import { CodeChip, FetchingBar, FileStatusBadge, FOCUS_RING, ListError, ListSkeleton, PaymentBadge, PRIMARY_BUTTON } from '../components/billing/billingUi';
import { AlertIcon, CheckIcon, DocumentIcon, FilePenIcon, PlusIcon, ReceiptIcon, XIcon } from '../components/icons';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';
import { FILES_PATH, FILE_STATUSES, formatAmount } from '../utils/billing';
import { formatDate } from '../utils/date';

/** Filtres de l'URL, nettoyés : une adresse modifiée à la main ne provoque jamais un 400. */
function readFilters(searchParams) {
  const filters = {};
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  const status = searchParams.get('status');
  if (FILE_STATUSES.includes(status)) filters.status = status;
  const clientId = readId(searchParams.get('client_id'));
  if (clientId) filters.client_id = clientId;
  return { ...filters, ...readPagination(searchParams) };
}

/** Lignes en attente de pièce : signalées en ambre, jamais par la couleur seule (icône + texte). */
function Justification({ file }) {
  const { t } = useTranslation('billing');
  if (file.lines_count === 0) return <span className="text-sm text-slate-500">{t('files.noLine')}</span>;
  if (file.pending_count > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-800">
        <AlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('files.pending', { count: file.pending_count })}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-emerald-800">
      <CheckIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {t('files.allJustified')}
    </span>
  );
}

/** Dossiers DEB : lecture pour tous ; ouverture par le personnel (billing:create). */
export default function BillingFiles() {
  const { t } = useTranslation('billing');
  const { can } = useAuth();
  const canCreate = can('billing:create');
  const fromHere = useFromHere();
  const returnHere = useHereAsReturn();
  const navigate = useNavigate();
  const openCreate = () => navigate(`${FILES_PATH}/nouveau`, { state: { returnTo: returnHere } });

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.search || filters.status || filters.client_id);
  const { data, isLoading, isFetching, isError, error, refetch } = useBillingFiles(filters);
  const clientSearch = useClientSearch(filters.client_id ?? '');

  const rows = data?.billing_files ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const filterFields = [
    { key: 'search', label: t('filters.search'), type: 'text', placeholder: t('files.searchPlaceholder'), grow: true },
    {
      key: 'client_id',
      label: t('files.filters.client'),
      type: 'combobox',
      options: clientSearch.options,
      onSearch: clientSearch.onSearch,
      loading: clientSearch.loading,
      selectedLabel: clientSearch.selectedLabel ?? (filters.client_id ? `#${filters.client_id}` : null),
    },
  ];

  const statusCards = [
    { value: '', label: t('files.cards.all'), tone: 'slate', icon: <DocumentIcon className={CARD_ICON} /> },
    { value: 'ouvert', label: t('files.cards.ouvert'), tone: 'sky', icon: <FilePenIcon className={CARD_ICON} /> },
    { value: 'facture', label: t('files.cards.facture'), tone: 'emerald', icon: <ReceiptIcon className={CARD_ICON} /> },
    { value: 'annule', label: t('files.cards.annule'), tone: 'slate', icon: <XIcon className={CARD_ICON} /> },
  ];

  const fileLink = (file, className = '') => (
    <Link
      to={`${FILES_PATH}/${file.id}`}
      state={fromHere}
      aria-label={t('files.openLabel', { number: file.number })}
      className={`inline-flex min-h-6 items-center rounded font-mono text-sm font-semibold tracking-wide text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING} ${className}`}
    >
      {file.number}
    </Link>
  );

  const columns = [
    {
      key: 'number',
      label: t('files.columns.number'),
      render: (file) => (
        <div>
          {fileLink(file)}
          {file.legacy_ref && <p className="mt-0.5 font-mono text-xs text-slate-500">{t('files.legacy', { ref: file.legacy_ref })}</p>}
        </div>
      ),
    },
    {
      key: 'client',
      label: t('files.columns.client'),
      wrap: true,
      render: (file) => (
        <div>
          <p className="font-medium text-slate-900">{file.client_name}</p>
          <p className="font-mono text-xs tabular-nums text-slate-500">{file.client_code}</p>
        </div>
      ),
    },
    {
      key: 'booking',
      label: t('files.columns.booking'),
      render: (file) =>
        file.booking_number ? <CodeChip>{file.booking_number}</CodeChip> : <span className="text-sm text-slate-500">{t('files.noBooking')}</span>,
    },
    { key: 'opened_on', label: t('files.columns.openedOn'), render: (file) => <span className="tabular-nums text-slate-700">{formatDate(file.opened_on)}</span> },
    { key: 'lines', label: t('files.columns.lines'), render: (file) => <Justification file={file} /> },
    {
      key: 'actual',
      label: t('files.columns.actual'),
      align: 'right',
      render: (file) => <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">{formatAmount(file.actual_total)}</span>,
    },
    { key: 'status', label: t('files.columns.status'), render: (file) => <FileStatusBadge status={file.status} /> },
    {
      key: 'payment',
      label: t('files.columns.payment'),
      render: (file) => (file.payment?.status ? <PaymentBadge status={file.payment.status} /> : <span className="text-slate-400">—</span>),
    },
  ];

  const createLink = (
    <Link to={`${FILES_PATH}/nouveau`} state={{ returnTo: returnHere }} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
      <PlusIcon className="h-4 w-4" />
      {t('files.new')}
    </Link>
  );

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('files.title')}</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 motion-safe:animate-pulse rounded bg-slate-200 align-middle" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{t('files.count', { count: pagination.total })}</span>
                <span className="hidden sm:inline"> · {t('files.subtitle')}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="billing_files" filters={filters} empty={data?.pagination?.total === 0} />
          {canCreate && createLink}
        </div>
      </header>

      <div className="mt-6">
        <FilterCards
          label={t('files.cards.label')}
          cards={statusCards}
          counts={data?.counts}
          selected={filters.status ?? ''}
          onSelect={(status) => handleFilterChange('status', status)}
          loading={isLoading}
        />
      </div>

      <div className="mt-4">
        <FilterBar fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label={t('files.listLabel')} className="mt-4">
        {isError ? (
          <ListError message={error?.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <ListSkeleton label={t('files.loading')} columns={7} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('files.empty')}
            hasFilters={hasFilters}
            filteredMessage={t('files.emptyFiltered')}
            emptyMessage={t('files.emptyCreate')}
            readOnlyMessage={t('files.emptyReadOnly')}
            createLabel={t('files.createLabel')}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
            icon={<DocumentIcon className="h-6 w-6" />}
          />
        ) : (
          <div data-testid="billing-files-results" aria-busy={isFetching} className="relative">
            <FetchingBar show={isFetching} />
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={rows} />
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {rows.map((file) => (
                  <li key={file.id}>
                    <article className="relative flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/60" aria-hidden="true">
                          <DocumentIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="leading-snug">{fileLink(file, "after:absolute after:inset-0 after:content-['']")}</h2>
                          <p className="mt-0.5 wrap-break-word text-sm font-medium text-slate-800">{file.client_name}</p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <FileStatusBadge status={file.status} />
                          {file.payment?.status && <PaymentBadge status={file.payment.status} />}
                        </div>
                      </div>
                      <dl className="mt-4 flex-1 space-y-1.5 text-sm">
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('files.columns.booking')}</dt>
                          <dd className={file.booking_number ? 'font-mono text-slate-800' : 'text-slate-500'}>{file.booking_number ?? t('files.noBooking')}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('files.columns.openedOn')}</dt>
                          <dd className="tabular-nums text-slate-800">{formatDate(file.opened_on)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('files.columns.actual')}</dt>
                          <dd className="font-medium tabular-nums text-slate-900">{formatAmount(file.actual_total)}</dd>
                        </div>
                      </dl>
                      <div className="mt-3 border-t border-slate-100 pt-3">
                        <Justification file={file} />
                      </div>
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
    </div>
  );
}
