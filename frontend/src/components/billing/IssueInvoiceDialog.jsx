import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { useToast } from '../../context/ToastContext';
import { useInvoicePreview, useIssueInvoice } from '../../hooks/useBilling';
import { useHereAsReturn } from '../../hooks/useReturnTo';
import { AlertIcon, InfoIcon, ReceiptIcon } from '../icons';
import { FOCUS_RING, ListError, PRIMARY_BUTTON, SECONDARY_BUTTON } from './billingUi';
import { INVOICES_PATH, formatAmount } from '../../utils/billing';
import { CLIENT_TYPE_LABELS } from '../../utils/clientTypes';
import { formatDate } from '../../utils/date';

const rate = (value, language) => (language === 'fr' ? String(value).replace('.', ',') : String(value));

function TotalRow({ label, value, strong = false }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? 'border-t border-slate-200 pt-2' : ''}`}>
      <dt className={strong ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd className={`whitespace-nowrap tabular-nums ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{formatAmount(value)}</dd>
    </div>
  );
}

/** Ce qui empêche l'émission, avec le moyen d'y remédier ; jamais par la couleur seule (icône + titre). */
function Blockers({ blockers, preview }) {
  const { t } = useTranslation('billing');
  const returnHere = useHereAsReturn();
  const { client } = preview.file;
  return (
    <div role="alert" className="rounded-lg bg-red-50 px-3 py-3 text-sm text-red-900 ring-1 ring-red-200">
      <p className="flex items-center gap-2 font-semibold">
        <AlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('issue.blockersTitle')}
      </p>
      <ul className="mt-2 space-y-2 pl-6">
        {blockers.map((blocker) => (
          <li key={blocker.code}>
            {blocker.code === 'unjustified_lines' && (
              <>
                <p>{t('issue.unjustified', { count: blocker.lines.length })}</p>
                <ul className="mt-1 list-disc pl-5">
                  {blocker.lines.map((line) => (
                    <li key={line.id}>{line.label}</li>
                  ))}
                </ul>
                <p className="mt-1 text-red-800">{t('issue.unjustifiedHint')}</p>
              </>
            )}
            {blocker.code === 'no_lines' && <p>{preview.kind === 'principale' ? t('issue.noLines') : t('issue.noLinesComplement')}</p>}
            {blocker.code === 'client_identity' && (
              <>
                <p>
                  {t('issue.clientIdentity', {
                    required: client.type === 'particulier' ? t('issue.requiredPerson') : t('issue.requiredCompany'),
                    category: CLIENT_TYPE_LABELS[client.type] ?? client.type,
                  })}
                </p>
                <Link
                  to={`/clients/${client.id}/edit`}
                  // Le client enregistré, on revient sur ce dossier et l'émission se rouvre (aperçu recalculé).
                  state={{ resume: true, returnTo: { ...returnHere, state: { ...returnHere.state, resumeIssue: true } } }}
                  className={`mt-1 inline-flex min-h-6 items-center rounded font-medium text-red-900 underline underline-offset-2 ${FOCUS_RING}`}
                >
                  {t('issue.completeClient')}
                </Link>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Émission d'une facture depuis la fiche d'un dossier : l'aperçu est calculé par le serveur (ce qui est
 * montré est ce qui sera émis), les empêchements sont listés, une identité de FORTRANS encore d'exemple se
 * confirme par une case. La facture émise s'ouvre aussitôt.
 */
export default function IssueInvoiceDialog({ open, file, onClose }) {
  const { t, i18n } = useTranslation('billing');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { data: preview, isLoading, isError, error, refetch } = useInvoicePreview(file.id, open);
  const issue = useIssueInvoice();
  const [confirmed, setConfirmed] = useState(false);
  const [serverError, setServerError] = useState(null);

  useEffect(() => {
    if (open) {
      setConfirmed(false);
      setServerError(null);
    }
  }, [open]);

  const complement = (preview?.kind ?? (file.status === 'facture' ? 'complement_debours' : 'principale')) === 'complement_debours';
  const title = complement ? t('issue.titleComplement', { number: file.number }) : t('issue.title', { number: file.number });
  const exampleIdentity = Boolean(preview?.warnings?.some((warning) => warning.code === 'example_identity'));
  const blocked = !preview || preview.blockers.length > 0;
  const canIssue = !blocked && (!exampleIdentity || confirmed) && !issue.isPending;

  function submit() {
    setServerError(null);
    issue.mutate(
      { fileId: file.id, data: { confirm_example_identity: exampleIdentity && confirmed } },
      {
        onSuccess: (invoice) => {
          showToast(t('issue.issued', { number: invoice.number }));
          onClose();
          navigate(`${INVOICES_PATH}/${invoice.id}`);
        },
        onError: (err) => setServerError(err.message),
      }
    );
  }

  let body;
  if (isError) {
    body = <ListError message={error?.message} onRetry={() => refetch()} />;
  } else if (isLoading || !preview) {
    body = (
      <div role="status" aria-busy="true" aria-label={t('issue.loading')} className="space-y-3">
        <div className="h-12 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
        <div className="h-40 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
      </div>
    );
  } else {
    const { totals, vat } = preview;
    body = (
      <div className="space-y-4">
        <p
          className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ring-1 ${
            preview.is_specimen ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-slate-50 text-slate-800 ring-slate-200'
          }`}
        >
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{preview.is_specimen ? t('issue.specimen', { date: formatDate(preview.start_date) }) : t('issue.real')}</span>
        </p>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <p className="font-medium text-slate-900">{t('issue.client', { name: preview.file.client.name })}</p>
          <p className="text-slate-600">{t('issue.linesCount', { count: preview.lines.length })}</p>
        </div>
        <dl className="space-y-2 rounded-lg bg-slate-50 px-3 py-3 text-sm ring-1 ring-slate-200">
          {!complement && (
            <>
              <TotalRow label={t('invoiceDetail.totals.servicesHt')} value={totals.prestations_ht} />
              <TotalRow label={t('invoiceDetail.totals.vat', { rate: rate(vat.effective_rate, i18n.language) })} value={totals.vat_amount} />
              <TotalRow label={t('invoiceDetail.totals.servicesTtc')} value={totals.prestations_ttc} />
            </>
          )}
          <TotalRow label={t('invoiceDetail.totals.outlays')} value={totals.debours} />
          {totals.cautions > 0 && <TotalRow label={t('invoiceDetail.totals.cautions')} value={totals.cautions} />}
          <TotalRow label={t('invoiceDetail.totals.gross')} value={totals.gross_total} strong />
        </dl>
        {preview.blockers.length > 0 && <Blockers blockers={preview.blockers} preview={preview} />}
        {preview.blockers.length === 0 && exampleIdentity && (
          <div className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <p className="flex items-center gap-2 font-semibold">
              <AlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('issue.exampleTitle')}
            </p>
            <p className="mt-1">{t('issue.exampleText')}</p>
            <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 font-medium">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className={`h-6 w-6 shrink-0 cursor-pointer rounded border-amber-400 text-slate-900 ${FOCUS_RING}`}
              />
              {t('issue.exampleConfirm')}
            </label>
          </div>
        )}
        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
            {serverError}
          </p>
        )}
      </div>
    );
  }

  return (
    <Modal open={open} title={title} onClose={onClose} busy={issue.isPending} size="lg" icon={<ReceiptIcon className="h-5 w-5" />}>
      {body}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={issue.isPending} className={SECONDARY_BUTTON}>
          {t('issue.close')}
        </button>
        <button type="button" onClick={submit} disabled={!canIssue} className={PRIMARY_BUTTON}>
          <ReceiptIcon className="h-4 w-4" />
          {issue.isPending ? t('issue.issuing') : preview?.is_specimen ? t('issue.confirmSpecimen') : t('issue.confirm')}
        </button>
      </div>
    </Modal>
  );
}
