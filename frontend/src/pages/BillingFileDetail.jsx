import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useBillingFile, useCancelBillingFile, useRemoveFileLine } from '../hooks/useBilling';
import { useFromHere, useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import Breadcrumbs from '../components/Breadcrumbs';
import NotFound from '../components/NotFound';
import ConfirmDialog from '../components/ConfirmDialog';
import ReasonDialog from '../components/ReasonDialog';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import BillingLineDialog from '../components/billing/BillingLineDialog';
import IssueInvoiceDialog from '../components/billing/IssueInvoiceDialog';
import ReceiptsSection from '../components/billing/ReceiptsSection';
import {
  CodeChip,
  FileStatusBadge,
  FOCUS_RING,
  InvoiceStatusBadge,
  ListError,
  NatureBadge,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  SpecimenBadge,
} from '../components/billing/billingUi';
import { AlertIcon, ArrowLeftIcon, CheckIcon, InfoIcon, LockIcon, PencilIcon, PlusIcon, ReceiptIcon, TrashIcon, XIcon } from '../components/icons';
import { readId } from '../utils/listParams';
import { FILES_PATH, INVOICES_PATH, formatAmount, lineVariance } from '../utils/billing';
import { formatDate, formatDateTime } from '../utils/date';

const CANCEL_REASON_MIN = 5;

/** Une facture peut s'émettre : dossier ouvert, ou facturé avec des lignes en attente d'un complément. */
function canIssueFile(file, can) {
  const pendingComplement = file.status === 'facture' && file.lines.some((line) => !line.invoice_id);
  return can('invoices:issue') && (file.status === 'ouvert' || pendingComplement);
}

/** Écart signé : dépassement (positif) en rouge, économie (négatif) en vert ; le signe dit le sens sans la couleur. */
function Variance({ value }) {
  if (value === null || value === undefined) return <span className="text-slate-400">—</span>;
  if (value === 0) return <span className="tabular-nums text-slate-600">{formatAmount(0)}</span>;
  const tone = value > 0 ? 'text-red-700' : 'text-emerald-700';
  return <span className={`tabular-nums ${tone}`}>{`${value > 0 ? '+' : '−'}${formatAmount(Math.abs(value))}`}</span>;
}

function Amount({ value, strong = false }) {
  const formatted = formatAmount(value);
  if (formatted === null) return <span className="text-slate-400">—</span>;
  return <span className={`whitespace-nowrap tabular-nums ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{formatted}</span>;
}

/** Justificatif d'un débours ou d'une caution : pièce, ou « pièce manquante » (icône + texte, jamais la couleur seule). */
function Receipt({ line }) {
  const { t } = useTranslation('billing');
  if (!line.justified) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-800">
        <AlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {line.actual_amount == null ? t('fileDetail.waitingAmount') : t('fileDetail.missingReceipt')}
      </span>
    );
  }
  return (
    <div className="text-sm">
      <p className="inline-flex items-center gap-1.5 text-slate-800">
        <CheckIcon className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        {t(`receiptTypes.${line.receipt_type}`)}
      </p>
      <p className="font-mono text-xs text-slate-600">
        {line.receipt_ref}
        {line.receipt_date ? ` · ${formatDate(line.receipt_date)}` : ''}
      </p>
    </div>
  );
}

function LineExtras({ line }) {
  const { t } = useTranslation('billing');
  const parts = [];
  if (line.paid_from) parts.push(t('fileDetail.paidBy', { mode: t(`paidFrom.${line.paid_from}`).toLowerCase() }));
  if (line.nature === 'caution' && line.actual_amount != null) {
    parts.push(line.recovered_at ? t('fileDetail.recovered', { date: formatDate(line.recovered_at) }) : t('fileDetail.notRecovered'));
  }
  if (parts.length === 0) return null;
  return <p className="mt-0.5 text-xs text-slate-500">{parts.join(' · ')}</p>;
}

/** Ligne facturée : figée, avec le numéro de sa facture (icône + texte). */
function InvoicedMark({ line }) {
  const { t } = useTranslation('billing');
  return (
    <span title={t('fileInvoices.lockedHint')} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-slate-600">
      <LockIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t('fileInvoices.invoicedLine', { number: line.invoice_number })}
    </span>
  );
}

/** Une section de lignes : tableau sur grand écran, cartes sur mobile. Une ligne facturée n'a plus d'action. */
function LineSection({ title, hint, notice, lines, outlays, canEdit, onAdd, addLabel, emptyLabel, onEdit, onRemove }) {
  const { t } = useTranslation('billing');
  const headingId = `section-${outlays ? 'debours' : 'prestations'}`;
  const editable = (line) => canEdit && !line.invoice_id;
  const actions = (line, Action) => (
    <>
      <Action onClick={() => onEdit(line)} tone="edit" label={t('fileDetail.editLine', { label: line.label })} title={t('actions.edit')} text={t('actions.edit')} icon={<PencilIcon className="h-4 w-4" />}>
        <PencilIcon className="h-4 w-4" />
      </Action>
      <Action onClick={() => onRemove(line)} tone="danger" label={t('fileDetail.removeLine', { label: line.label })} title={t('fileDetail.remove')} text={t('fileDetail.remove')} icon={<TrashIcon className="h-4 w-4" />}>
        <TrashIcon className="h-4 w-4" />
      </Action>
    </>
  );
  const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500';
  const thRight = `${th} text-right`;

  return (
    <section aria-labelledby={headingId} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
        <div>
          <h2 id={headingId} className="text-base font-semibold text-slate-900">
            {title} <span className="ml-1 text-sm font-normal tabular-nums text-slate-500">({lines.length})</span>
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">{hint}</p>
          {notice && (
            <p className="mt-2 flex items-start gap-2 text-sm text-sky-900">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {notice}
            </p>
          )}
        </div>
        {canEdit && (
          <button type="button" onClick={onAdd} className={`${SECONDARY_BUTTON} w-full sm:w-auto`}>
            <PlusIcon className="h-4 w-4" />
            {addLabel}
          </button>
        )}
      </header>
      {lines.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500 sm:px-6">{emptyLabel}</p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th scope="col" className={th}>{t('fileDetail.columns.label')}</th>
                  {!outlays && <th scope="col" className={thRight}>{t('fileDetail.columns.quantity')}</th>}
                  {!outlays && <th scope="col" className={thRight}>{t('fileDetail.columns.unitPrice')}</th>}
                  <th scope="col" className={thRight}>{t('fileDetail.columns.estimated')}</th>
                  <th scope="col" className={thRight}>{t('fileDetail.columns.actual')}</th>
                  <th scope="col" className={thRight}>{t('fileDetail.columns.variance')}</th>
                  {outlays && <th scope="col" className={th}>{t('fileDetail.columns.receipt')}</th>}
                  {canEdit && <th scope="col" className={th}><span className="sr-only">{t('fileDetail.columns.actions')}</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line) => (
                  <tr key={line.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{line.label}</p>
                      {outlays && <p className="text-xs text-slate-600">{line.third_party_name}</p>}
                      {outlays && line.nature === 'caution' && <div className="mt-1"><NatureBadge nature="caution" /></div>}
                      <LineExtras line={line} />
                      {line.invoice_id && <InvoicedMark line={line} />}
                    </td>
                    {!outlays && <td className="px-4 py-3 text-right tabular-nums text-slate-800">{line.quantity}</td>}
                    {!outlays && <td className="px-4 py-3 text-right"><Amount value={line.unit_price} /></td>}
                    <td className="px-4 py-3 text-right"><Amount value={line.estimated_amount} /></td>
                    <td className="px-4 py-3 text-right"><Amount value={line.actual_amount} strong={line.justified} /></td>
                    <td className="px-4 py-3 text-right"><Variance value={lineVariance(line)} /></td>
                    {outlays && <td className="px-4 py-3"><Receipt line={line} /></td>}
                    {canEdit && (
                      <td className="px-2 py-2">
                        {editable(line) && <div className="flex items-center justify-end gap-1">{actions(line, IconAction)}</div>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-slate-100 lg:hidden">
            {lines.map((line) => (
              <li key={line.id} className="px-4 py-4 sm:px-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="wrap-break-word font-medium text-slate-900">{line.label}</p>
                    {outlays && <p className="text-xs text-slate-600">{line.third_party_name}</p>}
                    <LineExtras line={line} />
                    {line.invoice_id && <InvoicedMark line={line} />}
                  </div>
                  {outlays && line.nature === 'caution' && <NatureBadge nature="caution" />}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  {!outlays && (
                    <>
                      <dt className="text-slate-500">{t('fileDetail.columns.quantity')} × {t('fileDetail.columns.unitPrice').toLowerCase()}</dt>
                      <dd className="text-right tabular-nums text-slate-800">
                        {line.quantity} × {formatAmount(line.unit_price)}
                      </dd>
                    </>
                  )}
                  <dt className="text-slate-500">{t('fileDetail.columns.estimated')}</dt>
                  <dd className="text-right"><Amount value={line.estimated_amount} /></dd>
                  <dt className="text-slate-500">{t('fileDetail.columns.actual')}</dt>
                  <dd className="text-right"><Amount value={line.actual_amount} strong={line.justified} /></dd>
                  <dt className="text-slate-500">{t('fileDetail.columns.variance')}</dt>
                  <dd className="text-right"><Variance value={lineVariance(line)} /></dd>
                </dl>
                {outlays && (
                  <div className="mt-3">
                    <Receipt line={line} />
                  </div>
                )}
                {editable(line) && <div className="mt-3 grid grid-cols-2 gap-2">{actions(line, CardAction)}</div>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function SummaryRow({ label, value, strong = false }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? 'border-t border-slate-200 pt-2' : ''}`}>
      <dt className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd>
        <Amount value={value} strong={strong} />
      </dd>
    </div>
  );
}

/** Situation : prévu, réel justifié, écart ; puis l'estimation de la facture à la TVA en vigueur. */
function Summary({ file }) {
  const { t } = useTranslation('billing');
  const { summary, vat } = file;
  const { totals } = summary;
  return (
    <section aria-labelledby="situation" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="situation" className="text-base font-semibold text-slate-900">{t('fileDetail.summary.title')}</h2>
      <dl className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-3">
        {[
          ['estimated', <Amount key="e" value={summary.estimated.total} />],
          ['actual', <Amount key="a" value={summary.actual.total} strong />],
          ['variance', <Variance key="v" value={summary.estimated.total > 0 ? summary.variance : null} />],
        ].map(([key, node]) => (
          <div key={key} className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200 sm:block">
            <dt className="text-xs font-medium text-slate-500">{t(`fileDetail.summary.${key}`)}</dt>
            <dd className="text-sm sm:mt-1 lg:text-base">{node}</dd>
          </div>
        ))}
      </dl>
      {summary.pending.count > 0 && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {t('fileDetail.summary.pending', { count: summary.pending.count })}
            {summary.pending.estimated > 0 && (
              <span className="block text-amber-800">{t('fileDetail.summary.pendingEstimated', { amount: formatAmount(summary.pending.estimated) })}</span>
            )}
          </span>
        </p>
      )}
      <dl className="mt-4 space-y-2 text-sm">
        <SummaryRow label={t('fileDetail.summary.servicesHt')} value={totals.prestations_ht} />
        <SummaryRow label={t('fileDetail.summary.vat', { rate: String(vat.effective_rate).replace('.', ',') })} value={totals.vat_amount} />
        <SummaryRow label={t('fileDetail.summary.servicesTtc')} value={totals.prestations_ttc} />
        <SummaryRow label={t('fileDetail.summary.outlays')} value={totals.debours} />
        <SummaryRow label={t('fileDetail.summary.cautions')} value={totals.cautions} />
        <SummaryRow label={t('fileDetail.summary.gross')} value={totals.gross_total} strong />
      </dl>
      <p className="mt-3 text-xs text-slate-500">{t('fileDetail.summary.estimateNote')}</p>
    </section>
  );
}

/** Factures du dossier : principale et compléments, annulées comprises (numéro conservé). */
function FileInvoices({ invoices }) {
  const { t } = useTranslation('billing');
  const fromHere = useFromHere();
  return (
    <section aria-labelledby="factures-dossier" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="factures-dossier" className="text-base font-semibold text-slate-900">
        {t('fileInvoices.title')} <span className="ml-1 text-sm font-normal tabular-nums text-slate-500">({invoices.length})</span>
      </h2>
      <ul className="mt-3 divide-y divide-slate-100">
        {invoices.map((invoice) => (
          <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5">
            <div className="min-w-0">
              <Link
                to={`${INVOICES_PATH}/${invoice.id}`}
                state={fromHere}
                aria-label={t('fileInvoices.open', { number: invoice.number })}
                className={`inline-flex min-h-6 items-center rounded font-mono text-sm font-semibold tracking-wide text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`}
              >
                {invoice.number}
              </Link>
              <p className="text-xs text-slate-600">
                {t(`invoiceKinds.${invoice.kind}`)} · {formatDate(invoice.issued_on)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="whitespace-nowrap text-sm font-medium tabular-nums text-slate-900">{formatAmount(invoice.gross_total)}</span>
              {invoice.is_specimen && <SpecimenBadge />}
              <InvoiceStatusBadge status={invoice.status} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Info({ file }) {
  const { t } = useTranslation('billing');
  const fromHere = useFromHere();
  const rows = [
    ['bl', file.bl_number, true],
    ['vessel', file.vessel],
    ['agent', file.shipping_agent],
    ['goods', file.goods_description],
    ['regime', file.customs_regime],
    ['clearance', file.clearance_place],
    ['taxable', formatAmount(file.taxable_value)],
    ['repertoire', file.repertoire_number],
    ['ct', file.ct_number],
  ].filter(([, value]) => value);
  const link = `inline-flex min-h-6 items-center rounded font-medium text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`;

  return (
    <section aria-labelledby="informations" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="informations" className="text-base font-semibold text-slate-900">{t('fileDetail.info')}</h2>
      <dl className="mt-4 space-y-2.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{t('fileDetail.fields.client')}</dt>
          <dd className="text-right">
            <Link to={`/clients/${file.client.id}`} state={fromHere} className={link}>{file.client.name}</Link>
            <span className="block font-mono text-xs text-slate-500">{file.client.code}</span>
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{t('fileDetail.fields.booking')}</dt>
          <dd className="text-right">
            {file.booking ? (
              file.booking.deleted_at ? (
                <span className="font-mono text-slate-700">
                  {file.booking.booking_number} <span className="text-xs text-slate-500">({t('fileDetail.fields.bookingDeleted')})</span>
                </span>
              ) : (
                <Link to={`/bookings/${file.booking.id}`} state={fromHere} className={`${link} font-mono`}>{file.booking.booking_number}</Link>
              )
            ) : (
              <span className="text-slate-500">{t('files.noBooking')}</span>
            )}
          </dd>
        </div>
        {file.legacy_ref && (
          <div className="flex justify-between gap-3">
            <dt className="text-slate-500">{t('fileDetail.fields.legacyRef')}</dt>
            <dd className="font-mono text-slate-800">{file.legacy_ref}</dd>
          </div>
        )}
        {rows.map(([key, value, mono]) => (
          <div key={key} className="flex justify-between gap-3">
            <dt className="shrink-0 text-slate-500">{t(`fileDetail.fields.${key}`)}</dt>
            <dd className={`wrap-break-word text-right text-slate-800 ${mono ? 'font-mono' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-5 text-sm font-semibold text-slate-900">
        {t('fileDetail.containers')}{' '}
        <span className="font-normal tabular-nums text-slate-500">({file.containers.length})</span>
      </h3>
      {file.containers.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">{t('fileDetail.noContainer')}</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {file.containers.map((container) => (
            <li key={container.id}>
              <Link to={`/containers/${container.id}`} state={fromHere} className={`inline-flex min-h-8 items-center rounded-md ${FOCUS_RING}`}>
                <CodeChip>{container.container_number}</CodeChip>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Fiche d'un dossier DEB : en-tête comme l'état DEB, situation, informations, prestations puis débours et cautions. */
export default function BillingFileDetail() {
  const { t } = useTranslation('billing');
  const { id } = useParams();
  const validId = readId(id);
  const { can } = useAuth();
  const { showToast } = useToast();
  const origin = useOrigin(FILES_PATH);
  const returnHere = useHereAsReturn();
  const { data: file, isLoading, isError, error, refetch } = useBillingFile(validId);
  const cancelFile = useCancelBillingFile();
  const removeLine = useRemoveFileLine();
  const [lineDialog, setLineDialog] = useState({ open: false, line: null, group: 'prestation' });
  const [issueOpen, setIssueOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removeError, setRemoveError] = useState(null);

  // Retour après avoir complété le client depuis l'émission : la fenêtre se rouvre (aperçu recalculé).
  // La demande est consommée aussitôt : un rechargement ou un retour arrière ne la rouvre pas.
  const location = useLocation();
  const navigate = useNavigate();
  const resumeIssue = Boolean(location.state?.resumeIssue);
  useEffect(() => {
    if (!resumeIssue || !file) return;
    const { resumeIssue: _consumed, ...rest } = location.state;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: rest });
    if (canIssueFile(file, can)) setIssueOpen(true);
  }, [resumeIssue, file, can, location.state, location.pathname, location.search, navigate]);

  const backLink = (
    <Link to={origin.to} state={origin.state} className={SECONDARY_BUTTON}>
      <ArrowLeftIcon className="h-4 w-4" />
      {t('fileDetail.backToList')}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title={t('fileDetail.notFound')} message={t('fileDetail.notFoundText')} backLink={backLink} />;
  }
  if (isError) {
    return (
      <div className="mx-auto max-w-7xl">
        <ListError message={error?.message} onRetry={() => refetch()} />
      </div>
    );
  }
  if (isLoading || !file) {
    return (
      <div className="mx-auto max-w-7xl" role="status" aria-busy="true" aria-label={t('fileDetail.loading')}>
        <span className="sr-only">{t('fileDetail.loading')}…</span>
        <div className="h-4 w-40 motion-safe:animate-pulse rounded bg-slate-200" aria-hidden="true" />
        <div className="mt-4 h-9 w-64 motion-safe:animate-pulse rounded bg-slate-200" aria-hidden="true" />
        <div className="mt-6 grid gap-4 lg:grid-cols-3" aria-hidden="true">
          <div className="h-56 motion-safe:animate-pulse rounded-xl bg-slate-100 lg:col-span-2" />
          <div className="h-56 motion-safe:animate-pulse rounded-xl bg-slate-100" />
        </div>
        <div className="mt-4 h-40 motion-safe:animate-pulse rounded-xl bg-slate-100" aria-hidden="true" />
      </div>
    );
  }

  const open = file.status === 'ouvert';
  const invoiced = file.status === 'facture';
  const canEdit = open && can('billing:update');
  // Dossier facturé : seuls des débours et cautions s'ajoutent encore, pour une facture complémentaire.
  const canEditOutlays = (open || invoiced) && can('billing:update');
  const canCancel = open && can('billing:cancel');
  const canIssue = canIssueFile(file, can);
  const invoices = file.invoices ?? [];
  const services = file.lines.filter((line) => line.nature === 'prestation');
  const outlays = file.lines.filter((line) => line.nature !== 'prestation');

  function confirmCancel(reason) {
    setCancelError(null);
    cancelFile.mutate(
      { id: file.id, reason },
      {
        onSuccess: () => {
          setCancelOpen(false);
          showToast(t('fileDetail.cancelled', { number: file.number }));
        },
        onError: (err) => setCancelError(err.message),
      }
    );
  }

  function confirmRemove() {
    const target = removeTarget;
    setRemoveError(null);
    removeLine.mutate(
      { fileId: file.id, lineId: target.id },
      {
        onSuccess: () => {
          setRemoveTarget(null);
          showToast(t('fileDetail.lineRemoved', { label: target.label }));
        },
        onError: (err) => setRemoveError(err.message),
      }
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      <Breadcrumbs items={[{ label: t('files.title'), to: origin.listHref }, { label: file.number }]} />

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-wide text-slate-900">{file.number}</h1>
            <FileStatusBadge status={file.status} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-medium text-slate-800">{file.client.name}</span>
            {' · '}
            {t('fileDetail.openedOn', { date: formatDate(file.opened_on) })}
            {file.legacy_ref && <> · {t('files.legacy', { ref: file.legacy_ref })}</>}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Link to={origin.to} state={origin.state} className={SECONDARY_BUTTON}>
            <ArrowLeftIcon className="h-4 w-4" />
            {origin.label}
          </Link>
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setCancelOpen(true);
              }}
              className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 transition hover:bg-red-50 ${FOCUS_RING}`}
            >
              <XIcon className="h-4 w-4" />
              {t('fileDetail.cancel')}
            </button>
          )}
          {canEdit && (
            <Link to={`${FILES_PATH}/${file.id}/modifier`} state={{ returnTo: returnHere }} className={canIssue ? SECONDARY_BUTTON : PRIMARY_BUTTON}>
              <PencilIcon className="h-4 w-4" />
              {t('fileDetail.edit')}
            </Link>
          )}
          {canIssue && (
            <button type="button" onClick={() => setIssueOpen(true)} className={PRIMARY_BUTTON}>
              <ReceiptIcon className="h-4 w-4" />
              {invoiced ? t('issue.buttonComplement') : t('issue.button')}
            </button>
          )}
        </div>
      </header>

      {file.status === 'annule' && (
        <div role="status" className="mt-4 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800">
          <p className="font-semibold">{t('fileDetail.cancelledBanner', { date: formatDateTime(file.cancelled_at) })}</p>
          <p className="mt-0.5 wrap-break-word">{file.cancel_reason}</p>
        </div>
      )}

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Summary file={file} />
        </div>
        <div className="flex flex-col gap-4">
          {invoices.length > 0 && <FileInvoices invoices={invoices} />}
          <Info file={file} />
        </div>
      </div>

      <div className="mt-4">
        <ReceiptsSection file={file} />
      </div>

      <div className="mt-4 flex flex-col gap-4">
        <LineSection
          title={t('fileDetail.services')}
          hint={t('fileDetail.servicesHint')}
          lines={services}
          canEdit={canEdit}
          addLabel={t('fileDetail.addService')}
          emptyLabel={t('fileDetail.noServices')}
          onAdd={() => setLineDialog({ open: true, line: null, group: 'prestation' })}
          onEdit={(line) => setLineDialog({ open: true, line, group: 'prestation' })}
          onRemove={(line) => {
            setRemoveError(null);
            setRemoveTarget(line);
          }}
        />
        <LineSection
          outlays
          title={t('fileDetail.outlays')}
          hint={t('fileDetail.outlaysHint')}
          lines={outlays}
          canEdit={canEditOutlays}
          notice={invoiced && canEditOutlays ? t('fileInvoices.complementHint') : null}
          addLabel={t('fileDetail.addOutlay')}
          emptyLabel={t('fileDetail.noOutlays')}
          onAdd={() => setLineDialog({ open: true, line: null, group: 'outlay' })}
          onEdit={(line) => setLineDialog({ open: true, line, group: 'outlay' })}
          onRemove={(line) => {
            setRemoveError(null);
            setRemoveTarget(line);
          }}
        />
      </div>

      <BillingLineDialog
        open={lineDialog.open}
        fileId={file.id}
        line={lineDialog.line}
        group={lineDialog.group}
        onClose={() => setLineDialog((current) => ({ ...current, open: false, line: null }))}
      />

      {canIssue && <IssueInvoiceDialog open={issueOpen} file={file} onClose={() => setIssueOpen(false)} />}

      <ReasonDialog
        open={cancelOpen}
        title={t('fileDetail.cancelTitle', { number: file.number })}
        description={t('fileDetail.cancelText')}
        label={t('fileDetail.cancelReason')}
        confirmLabel={t('fileDetail.cancel')}
        minLength={CANCEL_REASON_MIN}
        loading={cancelFile.isPending}
        error={cancelError}
        onConfirm={confirmCancel}
        onCancel={() => setCancelOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={removeTarget ? t('fileDetail.removeTitle', { label: removeTarget.label }) : ''}
        message={removeTarget ? t('fileDetail.removeText', { number: file.number }) : ''}
        confirmLabel={t('fileDetail.remove')}
        cancelLabel={t('actions.cancel')}
        loading={removeLine.isPending}
        error={removeError}
        onConfirm={confirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
