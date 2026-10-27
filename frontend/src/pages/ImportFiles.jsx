import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCommitImportFile, useLoadImportFile, useUploadImportFile } from '../hooks/useImports';
import { useHereAsReturn } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import { useAuth } from '../context/AuthContext';
import ExcelReport from '../components/imports/ExcelReport';
import PdfBookingPreview from '../components/imports/PdfBookingPreview';
import ImportHistory, { FileKindTile, FileStatusBadge } from '../components/imports/ImportHistory';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  DocumentIcon,
  FilePenIcon,
  RefreshIcon,
  SearchIcon,
  SpreadsheetIcon,
  UploadIcon,
  XIcon,
} from '../components/icons';
import { formatDateTime } from '../utils/date';

// Mêmes limites que le serveur (middleware uploadImportFile), vérifiées avant l'envoi.
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

function formatSize(bytes) {
  const format = (value) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  if (bytes >= 1024 * 1024) return `${format(bytes / 1024 / 1024)} Mo`;
  return `${format(bytes / 1024)} Ko`;
}

function checkFile(file) {
  if (!/\.(xlsx|pdf)$/i.test(file.name)) return 'Seuls les fichiers Excel (.xlsx) et PDF sont acceptés.';
  if (file.size > MAX_FILE_SIZE) return 'Fichier trop volumineux (5 Mo maximum).';
  return null;
}

function Spinner() {
  return <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent opacity-70 motion-safe:animate-spin" aria-hidden="true" />;
}

function ErrorBox({ children }) {
  return (
    <div role="alert" className="flex gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-inset ring-red-200">
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const STEPS = ['Choisir le fichier', 'Vérifier l’aperçu', 'Importer'];

/** Étapes de l'import : où en est l'utilisateur, en mots (pas seulement en couleur). */
function Steps({ current }) {
  return (
    <ol aria-label="Étapes de l’import" className="grid grid-cols-3 gap-2">
      {STEPS.map((label, index) => {
        const step = index + 1;
        const done = step < current;
        const active = step === current;
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className={`flex flex-col items-start gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium ring-1 ring-inset min-[400px]:flex-row min-[400px]:items-center min-[400px]:gap-2 sm:px-3 sm:text-sm ${
              active ? 'bg-slate-900 text-white ring-slate-900' : done ? 'bg-emerald-50 text-emerald-800 ring-emerald-600/20' : 'bg-white text-slate-600 ring-slate-200'
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                active ? 'bg-white text-slate-900' : done ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
              aria-hidden="true"
            >
              {done ? <CheckIcon className="h-3.5 w-3.5" /> : step}
            </span>
            <span className="min-w-0 break-words hyphens-auto">
              {label}
              {done && <span className="sr-only"> (fait)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Formats acceptés, dits dans la zone de dépôt.
const FORMATS = [
  { Icon: SpreadsheetIcon, label: 'Excel de suivi des bookings', detail: '.xlsx · 100 lignes au plus', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
  { Icon: DocumentIcon, label: 'PDF de confirmation de booking', detail: 'généré par la compagnie (pas de scan)', tone: 'bg-red-50 text-red-700 ring-red-600/20' },
];

/** Le PDF lu est-il complet, et le booking pas encore enregistré ? */
const pdfReady = (read) => (read?.missing ?? []).length === 0 && !read?.existing_booking;

export default function ImportFiles() {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef(null);
  const previewRef = useRef(null);
  const navigate = useNavigate();
  const here = useHereAsReturn();
  const { user } = useAuth();

  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);
  const [dragging, setDragging] = useState(false);
  // Fichier conservé en cours : analysé, repris depuis l'historique ou importé.
  const [current, setCurrent] = useState(null);
  const [focusPreview, setFocusPreview] = useState(false);

  const upload = useUploadImportFile();
  const commit = useCommitImportFile();
  const load = useLoadImportFile();
  const busy = upload.isPending || commit.isPending || load.isPending;

  // Après une analyse ou une reprise : l'aperçu est montré et annoncé (focus sur son titre).
  useEffect(() => {
    if (!focusPreview) return;
    previewRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    previewRef.current?.focus({ preventScroll: true });
    setFocusPreview(false);
  }, [focusPreview, current]);

  function resetAll() {
    upload.reset();
    commit.reset();
    load.reset();
    setCurrent(null);
  }

  function chooseFile(chosen) {
    resetAll();
    if (!chosen) {
      setFile(null);
      setFileError(null);
      return;
    }
    const error = checkFile(chosen);
    setFileError(error);
    setFile(error ? null : chosen);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    chooseFile(event.dataTransfer?.files?.[0] ?? null);
  }

  function handleAnalyse() {
    commit.reset();
    load.reset();
    upload.mutate(file, {
      onSuccess: (saved) => {
        setCurrent(saved);
        setFocusPreview(true);
      },
    });
  }

  function handleRestart() {
    resetAll();
    setFile(null);
    setFileError(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  function handleResume(stored) {
    resetAll();
    setFile(null);
    setFileError(null);
    load.mutate(stored.id, {
      onSuccess: (loaded) => {
        setCurrent(loaded);
        setFocusPreview(true);
      },
    });
  }

  function handleCommit() {
    commit.mutate(current.id, { onSuccess: (updated) => setCurrent(updated) });
  }

  /** Booking incomplet ou à ajuster : le formulaire s'ouvre pré-rempli avec ce qui a été lu. */
  function openBookingForm() {
    navigate('/bookings/new', { state: { prefill: current.preview.document.fields, prefillSource: current.file_name, returnTo: here } });
  }

  const imported = current?.status === 'imported';
  const failed = current?.status === 'failed';
  const step = imported ? 4 : current && !failed ? 3 : file || current ? 2 : 1;
  const excelResult = current?.kind === 'excel' ? (imported ? current.result : current.preview) : null;
  const pdfDocument = current?.kind === 'pdf' ? current.preview?.document : null;
  const nothingToImport = excelResult ? Object.values(excelResult.report.created).every((count) => count === 0) : false;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Import de fichiers</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Importez le fichier Excel de suivi des bookings ou le PDF de confirmation d’un booking. Chaque fichier est d’abord analysé : rien n’est
          enregistré avant votre confirmation, et il reste disponible dans l’historique.
        </p>
      </header>

      <Steps current={step} />

      <section aria-labelledby="import-file-title" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 id="import-file-title" className="text-base font-semibold text-slate-900">
          Fichier
        </h2>

        {/* Zone de dépôt : glisser-déposer, ou le bouton (le champ fichier est caché). */}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors duration-150 ${
            dragging ? 'border-slate-500 bg-slate-100' : 'border-slate-300 bg-slate-50/60'
          }`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-600 shadow-sm ring-1 ring-slate-200" aria-hidden="true">
            <UploadIcon className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-800">{dragging ? 'Déposez le fichier pour le choisir' : 'Glissez le fichier ici, ou'}</p>
          <label
            htmlFor={inputId}
            className={`${SECONDARY} mt-2 has-focus-visible:ring-2 has-focus-visible:ring-slate-400 ${busy ? 'pointer-events-none opacity-60' : ''}`}
          >
            <DocumentIcon className="h-4 w-4" />
            Choisir un fichier
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            aria-label="Fichier à importer (.xlsx ou .pdf)"
            accept=".xlsx,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf"
            aria-describedby={hintId}
            aria-invalid={Boolean(fileError)}
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
            disabled={busy}
            className="sr-only"
          />
          <ul id={hintId} aria-label="Formats acceptés" className="mt-5 grid w-full max-w-xl gap-2 text-left sm:grid-cols-2">
            {FORMATS.map(({ Icon, label, detail, tone }) => (
              <li key={label} className="flex items-start gap-2.5 rounded-lg bg-white px-3 py-2.5 ring-1 ring-slate-200">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${tone}`} aria-hidden="true">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 text-xs">
                  <span className="block font-medium text-slate-800">{label}</span>
                  <span className="block text-slate-500">{detail}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">5 Mo au plus par fichier.</p>
        </div>

        {(file || current) && (
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 px-4 py-3 sm:flex-row sm:items-center">
            <FileKindTile kind={file ? (/\.pdf$/i.test(file.name) ? 'pdf' : 'excel') : current.kind} />
            <p className="min-w-0 flex-1 text-sm">
              <span className="block font-medium text-slate-900 [overflow-wrap:anywhere]">{file ? file.name : current.file_name}</span>
              <span className="text-slate-500">
                {file ? formatSize(file.size) : `${formatSize(current.size_bytes)} · repris de l’historique (téléversé le ${formatDateTime(current.created_at)})`}
              </span>
            </p>
            {current && <FileStatusBadge status={current.status} />}
            <button type="button" onClick={handleRestart} disabled={busy} className={SECONDARY} aria-label={`Retirer le fichier ${file ? file.name : current.file_name}`}>
              <XIcon className="h-4 w-4" />
              Retirer
            </button>
          </div>
        )}

        {fileError && <ErrorBox>{fileError}</ErrorBox>}
        {upload.error && <ErrorBox>{upload.error.message}</ErrorBox>}
        {load.error && <ErrorBox>{load.error.message}</ErrorBox>}
        {failed && (
          <ErrorBox>
            <p className="font-medium">Ce fichier n’a pas pu être lu.</p>
            <p>{current.error}</p>
            <p className="mt-1 text-red-800/80">Il est gardé dans l’historique ; choisissez un autre fichier pour recommencer.</p>
          </ErrorBox>
        )}

        {(file || !current) && (
          <div className="flex justify-end">
            {/* Une fois l'aperçu affiché, l'action principale devient l'import : celle-ci passe au second plan. */}
            <button type="button" onClick={handleAnalyse} disabled={!file || busy} className={`${current && !failed ? SECONDARY : PRIMARY} w-full sm:w-auto`}>
              {upload.isPending ? <Spinner /> : current && !failed ? <RefreshIcon className="h-4 w-4" /> : <SearchIcon className="h-4 w-4" />}
              {upload.isPending ? 'Analyse en cours…' : current && !failed ? 'Analyser à nouveau' : 'Analyser le fichier'}
            </button>
          </div>
        )}
        {load.isPending && (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
            <Spinner />
            Chargement du fichier…
          </p>
        )}
      </section>

      {current && !failed && (
        <section aria-labelledby="import-report-title" className="space-y-4">
          <div>
            <h2 id="import-report-title" ref={previewRef} tabIndex={-1} className="scroll-mt-6 text-lg font-semibold text-slate-900 focus:outline-none">
              {imported ? "Résultat de l'import" : 'Aperçu'}
            </h2>
            {imported ? (
              <p role="status" className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
                <CheckCircleIcon className="h-4 w-4 shrink-0" />
                Import terminé{current.imported_at ? ` le ${formatDateTime(current.imported_at)}` : ''}.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-600">Aucune donnée n’a encore été enregistrée. Vérifiez l’aperçu puis confirmez l’import.</p>
            )}
          </div>

          {excelResult && <ExcelReport key={`${current.id}-${current.status}`} result={excelResult} />}
          {pdfDocument && <PdfBookingPreview document={pdfDocument} imported={imported ? current.result?.booking : null} />}

          {commit.error && (
            <ErrorBox>
              <p>{commit.error.message}</p>
            </ErrorBox>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-end">
            {imported ? (
              <>
                <button type="button" onClick={handleRestart} className={SECONDARY}>
                  <RefreshIcon className="h-4 w-4" />
                  Importer un autre fichier
                </button>
                {current.kind === 'pdf' && current.result?.booking ? (
                  <OriginLink to={`/bookings/${current.result.booking.id}`} className={PRIMARY}>
                    Voir le booking
                    <ArrowRightIcon className="h-4 w-4" />
                  </OriginLink>
                ) : (
                  <Link to="/bookings" className={PRIMARY}>
                    Voir les bookings
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                )}
              </>
            ) : current.kind === 'pdf' ? (
              <>
                {!pdfReady(pdfDocument) && !pdfDocument?.existing_booking && (
                  <p className="text-sm text-slate-600 sm:mr-auto">Des informations manquent : complétez-les dans le formulaire du booking.</p>
                )}
                {pdfDocument?.existing_booking ? (
                  !pdfDocument.existing_booking.deleted && (
                    <OriginLink to={`/bookings/${pdfDocument.existing_booking.id}`} className={SECONDARY}>
                      Voir le booking existant
                      <ArrowRightIcon className="h-4 w-4" />
                    </OriginLink>
                  )
                ) : pdfReady(pdfDocument) ? (
                  <>
                    <button type="button" onClick={openBookingForm} disabled={busy} className={SECONDARY}>
                      <FilePenIcon className="h-4 w-4" />
                      Ouvrir dans le formulaire
                    </button>
                    <button type="button" onClick={handleCommit} disabled={busy} className={PRIMARY}>
                      {commit.isPending ? <Spinner /> : <CheckIcon className="h-4 w-4" />}
                      {commit.isPending ? 'Création…' : 'Créer le booking'}
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={openBookingForm} disabled={busy} className={PRIMARY}>
                    <FilePenIcon className="h-4 w-4" />
                    Compléter dans le formulaire
                  </button>
                )}
              </>
            ) : (
              <>
                {nothingToImport && <p className="text-sm text-slate-600 sm:mr-auto">Rien de nouveau à importer : tout est déjà en base.</p>}
                <button type="button" onClick={handleCommit} disabled={nothingToImport || busy} className={PRIMARY}>
                  {commit.isPending ? <Spinner /> : <UploadIcon className="h-4 w-4" />}
                  {commit.isPending ? 'Import en cours…' : 'Importer'}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <ImportHistory currentUserId={user?.id} isAdmin={user?.role === 'admin'} onResume={handleResume} />
    </div>
  );
}
