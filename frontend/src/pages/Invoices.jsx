import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInvoices } from '../hooks/useBilling';
import { useClientSearch } from '../hooks/useClientSearch';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useFromHere } from '../hooks/useReturnTo';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import ExportMenu from '../components/ExportMenu';
import FilterBar from '../components/FilterBar';
import EmptyState from '../components/EmptyState';
import FilterCards, { CARD_ICON } from '../components/billing/FilterCards';
import { FetchingBar, FOCUS_RING, InvoiceStatusBadge, ListError, ListSkeleton, SpecimenBadge } from '../components/billing/billingUi';
import { CheckCircleIcon, ReceiptIcon, XIcon } from '../components/icons';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';
import { FILES_PATH, INVOICES_PATH, INVOICE_KINDS, INVOICE_STATUSES, formatAmount } from '../utils/billing';
import { formatDate } from '../utils/date';

const SERIES = ['false', 'true'];

/** Filtres de l'URL, nettoyés : une adresse modifiée à la main ne provoque jamais un 400. */
function readFilters(searchParams) {
  const filters = {};
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  const status = searchParams.get('status');
  if (INVOICE_STATUSES.includes(status)) filters.status = status;
  const kind = searchParams.get('kind');
  if (INVOICE_KINDS.includes(kind)) filters.kind = kind;
  const specimen = searchParams.get('specimen');
  if (SERIES.includes(specimen)) filters.specimen = specimen;
  const clientId = readId(searchParams.get('client_id'));
  if (clientId) filters.client_id = clientId;
  return { ...filters, ...readPagination(searchParams) };
}

/** Spécimen et complément de débours, dits en toutes lettres sous le numéro. */
function InvoiceMarks({ invoice }) {
  const { t } = useTranslation('billing');
  if (!invoice.is_specimen && invoice.kind !== 'complement_debours') return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      {invoice.is_specimen && <SpecimenBadge />}
      {invoice.kind === 'complement_debours' && <span className="text-xs text-slate-600">{t('invoiceKinds.complement_debours')}</span>}
    </div>
  );
}

/** Factures : lecture pour tous. Une facture s'émet depuis la fiche de son dossier, jamais d'ici. */
export default function Invoices() {
  const { t } = useTranslation('billing');
  const fromHere = useFromHere();
  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.search || filters.status || filters.kind || filters.specimen || filters.client_id);
  const { data, isLoading, isFetching, isError, error, refetch } = useInvoices(filters);
  const clientSearch = useClientSearch(filters.client_id ?? '');

  const rows = data?.invoices ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const filterFields = [
    { key: 'search', label: t('filters.search'), type: 'text', placeholder: t('invoices.searchPlaceholder'), grow: true },
    {
      key: 'kind',
      label: t('invoices.filters.kind'),
      type: 'select',
      placeholder: t('invoices.filters.allKinds'),
      options: INVOICE_KINDS.map((kind) => ({ value: kind, label: t(`invoiceKinds.${kind}`) })),
    },
    {
      key: 'specimen',
      label: t('invoices.filters.series'),
      type: 'select',
      placeholder: t('invoices.filters.allSeries'),
      options: [
        { value: 'false', label: t('invoices.filters.real') },
        { value: 'true', label: t('invoices.filters.specimens') },
      ],
    },
    {
      key: 'client_id',
      label: t('invoices.columns.client'),
      type: 'combobox',
      options: clientSearch.options,
      onSearch: clientSearch.onSearch,
      loading: clientSearch.loading,
      selectedLabel: clientSearch.selectedLabel ?? (filters.client_id ? `#${filters.client_id}` : null),
    },
  ];

  const statusCards = [
    { value: '', label: t('invoices.cards.all'), tone: 'slate', icon: <ReceiptIcon className={CARD_ICON} /> },
    { value: 'emise', label: t('invoices.cards.emise'), tone: 'emerald', icon: <CheckCircleIcon className={CARD_ICON} /> },
    { value: 'annulee', label: t('invoices.cards.annulee'), tone: 'red', icon: <XIcon className={CARD_ICON} /> },
  ];

  const invoiceLink = (invoice, className = '') => (
    <Link
      to={`${INVOICES_PATH}/${invoice.id}`}
      state={fromHere}
      aria-label={t('invoices.openLabel', { number: invoice.number })}
      className={`inline-flex min-h-6 items-center rounded font-mono text-sm font-semibold tracking-wide text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING} ${className}`}
    >
      {invoice.number}
    </Link>
  );

  const fileLink = (invoice) => (
    <Link
      to={`${FILES_PATH}/${invoice.file_id}`}
      state={fromHere}
      className={`relative z-10 inline-flex min-h-6 items-center rounded font-mono text-sm text-slate-700 underline-offset-2 hover:underline ${FOCUS_RING}`}
    >
      {invoice.file_number}
    </Link>
  );

  const columns = [
    {
      key: 'number',
      label: t('invoices.columns.number'),
      render: (invoice) => (
        <div>
          {invoiceLink(invoice)}
          <InvoiceMarks invoice={invoice} />
        </div>
      ),
    },
    {
      key: 'client',
      label: t('invoices.columns.client'),
      wrap: true,
      render: (invoice) => (
        <div>
          <p className="font-medium text-slate-900">{invoice.client_name}</p>
          <p className="font-mono text-xs tabular-nums text-slate-500">{invoice.client_code}</p>
        </div>
      ),
    },
    { key: 'file', label: t('invoices.columns.file'), render: fileLink },
    { key: 'issued_on', label: t('invoices.columns.issuedOn'), render: (invoice) => <span className="tabular-nums text-slate-700">{formatDate(invoice.issued_on)}</span> },
    {
      key: 'total',
      label: t('invoices.columns.total'),
      align: 'right',
      render: (invoice) => <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">{formatAmount(invoice.gross_total)}</span>,
    },
    { key: 'status', label: t('invoices.columns.status'), render: (invoice) => <InvoiceStatusBadge status={invoice.status} /> },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('invoices.title')}</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 motion-safe:animate-pulse rounded bg-slate-200 align-middle" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{t('invoices.count', { count: pagination.total })}</span>
                <span className="hidden sm:inline"> · {t('invoices.subtitle')}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="invoices" filters={filters} empty={data?.pagination?.total === 0} />
        </div>
      </header>

      <div className="mt-6">
        <FilterCards
          label={t('invoices.cards.label')}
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

      <section aria-label={t('invoices.listLabel')} className="mt-4">
        {isError ? (
          <ListError message={error?.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <ListSkeleton label={t('invoices.loading')} columns={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('invoices.empty')}
            hasFilters={hasFilters}
            filteredMessage={t('invoices.emptyFiltered')}
            emptyMessage={t('invoices.emptyText')}
            readOnlyMessage={t('invoices.emptyText')}
            onReset={resetFilters}
            icon={<ReceiptIcon className="h-6 w-6" />}
          />
        ) : (
          <div data-testid="invoices-results" aria-busy={isFetching} className="relative">
            <FetchingBar show={isFetching} />
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={rows} />
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {rows.map((invoice) => (
                  <li key={invoice.id}>
                    <article className="relative flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/60" aria-hidden="true">
                          <ReceiptIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h2 className="leading-snug">{invoiceLink(invoice, "after:absolute after:inset-0 after:content-['']")}</h2>
                          <p className="mt-0.5 wrap-break-word text-sm font-medium text-slate-800">{invoice.client_name}</p>
                          <InvoiceMarks invoice={invoice} />
                        </div>
                        <InvoiceStatusBadge status={invoice.status} />
                      </div>
                      <dl className="mt-4 flex-1 space-y-1.5 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-slate-500">{t('invoices.columns.file')}</dt>
                          <dd>{fileLink(invoice)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('invoices.columns.issuedOn')}</dt>
                          <dd className="tabular-nums text-slate-800">{formatDate(invoice.issued_on)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-slate-500">{t('invoices.columns.total')}</dt>
                          <dd className="font-medium tabular-nums text-slate-900">{formatAmount(invoice.gross_total)}</dd>
                        </div>
                      </dl>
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
