import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertIcon, CheckIcon, ExternalLinkIcon, InfoIcon, UploadIcon } from './icons';
import { useReadBookingDocument } from '../hooks/useBookings';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

const plural = (count, singular, pluralForm) => `${count} ${count > 1 ? pluralForm : singular}`;

/**
 * Création d'un booking à partir d'un document : classeur Excel (modèle « GESTION DES
 * BOOKING ») ou PDF généré par la compagnie. Le serveur lit le document sans rien enregistrer ;
 * `onApply` pré-remplit les champs encore vides du formulaire et renvoie ce qui a été fait,
 * affiché ici : champs repris (à vérifier), saisies conservées, champs à compléter, alertes.
 *
 * @param {Object} props
 * @param {(result: Object) => { filled: {field, label, value}[], kept: {field, label, value}[], missing: {field, label}[] }} props.onApply
 * @param {(field: string) => void} props.onFocusField
 */
export default function BookingDocumentImport({ onApply, onFocusField }) {
  const readDocument = useReadBookingDocument();
  const inputRef = useRef(null);
  const inputId = useId();
  const [report, setReport] = useState(null);

  async function handleFile(event) {
    const file = event.target.files?.[0];
    // Le même fichier peut être choisi à nouveau (après correction du document).
    event.target.value = '';
    if (!file) return;
    setReport(null);
    try {
      const result = await readDocument.mutateAsync(file);
      setReport({ result, ...onApply(result) });
    } catch {
      // Message affiché ci-dessous (readDocument.error) ; la saisie reste intacte.
    }
  }

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900">Importer un document</p>
          <p className="mt-0.5 text-sm text-slate-600">
            Classeur Excel (.xlsx) au modèle « Gestion des booking » ou PDF de confirmation généré par la compagnie (pas de scan). Seuls
            les champs vides sont remplis ; rien n’est enregistré avant « Créer le booking ».
          </p>
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".xlsx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          onChange={handleFile}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={readDocument.isPending}
          className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-100 disabled:cursor-wait disabled:opacity-70 ${FOCUS_RING}`}
        >
          {readDocument.isPending ? (
            <span className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <UploadIcon className="h-4 w-4" />
          )}
          {readDocument.isPending ? 'Lecture du document…' : 'Choisir un document'}
        </button>
      </div>

      {readDocument.isError && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          <AlertIcon className="mt-0.5 h-4 w-4" />
          {readDocument.error?.message || 'Impossible de lire ce document.'}
        </p>
      )}

      <div aria-live="polite">{report && <ImportReport report={report} onFocusField={onFocusField} />}</div>
    </div>
  );
}

function ImportReport({ report, onFocusField }) {
  const { result, filled, kept, missing } = report;
  return (
    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 text-sm">
      <p className="font-medium text-slate-900">
        Lu dans « {result.file} » :{' '}
        {filled.length > 0 ? `${plural(filled.length, 'champ pré-rempli', 'champs pré-remplis')}, à vérifier.` : 'aucun champ vide à pré-remplir.'}
      </p>

      {filled.length > 0 && (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {filled.map((item) => (
            <li key={item.field} className="flex min-w-0 items-start gap-2 text-slate-700">
              <CheckIcon className="mt-0.5 h-4 w-4 text-emerald-600" />
              <span className="min-w-0 break-words">
                <span className="text-slate-500">{item.label} :</span> <span className="font-medium text-slate-900">{item.value}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {kept.length > 0 && (
        <div className="rounded-lg bg-slate-100 px-3 py-2 text-slate-700">
          <p className="font-medium">Votre saisie est conservée :</p>
          <ul className="mt-1 space-y-0.5">
            {kept.map((item) => (
              <li key={item.field} className="break-words">
                {item.label} — le document indique « {item.value} ».
              </li>
            ))}
          </ul>
        </div>
      )}

      {missing.length > 0 && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ring-1 ring-inset ring-amber-600/20">
          <p className="font-medium">À compléter avant de valider :</p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {missing.map((item) => (
              <li key={item.field}>
                <button
                  type="button"
                  onClick={() => onFocusField(item.field)}
                  className={`min-h-6 cursor-pointer rounded underline underline-offset-2 hover:text-amber-950 ${FOCUS_RING}`}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Information pas encore disponible ? Enregistrez un brouillon et terminez plus tard.</p>
        </div>
      )}

      {result.warnings.length > 0 && (
        <ul className="space-y-1">
          {result.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2 text-slate-700">
              <InfoIcon className="mt-0.5 h-4 w-4 text-sky-600" />
              <span className="min-w-0 break-words">{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {result.existing_booking && !result.existing_booking.deleted && (
        <Link
          to={`/bookings/${result.existing_booking.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex min-h-11 items-center gap-1.5 rounded font-medium text-slate-900 underline underline-offset-2 sm:min-h-6 ${FOCUS_RING}`}
        >
          Voir le booking {result.existing_booking.booking_number} (nouvel onglet)
          <ExternalLinkIcon className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
