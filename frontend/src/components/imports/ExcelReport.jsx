import { useState } from 'react';
import StatCard from '../StatCard';
import StatusBadge from '../StatusBadge';
import Table from '../Table';
import { AlertIcon, CheckCircleIcon, DocumentIcon, InfoIcon, SearchIcon } from '../icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const SECONDARY = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`;

const ROW_COLORS = {
  new: 'bg-green-50 text-green-700 ring-green-600/20',
  existing: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  error: 'bg-red-50 text-red-700 ring-red-600/20',
};
const PREVIEW_LABELS = { new: 'À créer', existing: 'Déjà présent', error: 'Erreur' };
const RESULT_LABELS = { new: 'Créé', existing: 'Déjà présent', error: 'Erreur' };

const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count > 1 ? pluralWord : word}`;

/** Ce que l'import crée (aperçu) ou a créé (résultat), en chiffres. */
function Summary({ report }) {
  const { created } = report;
  const items = [
    { label: 'Bookings', value: created.bookings },
    { label: 'Conteneurs', value: created.containers },
    { label: 'Mouvements IN', value: created.movements },
    { label: 'Clients', value: created.clients },
    // Clients existants dont un emplacement de téléphone vide a été rempli.
    ...(report.updated?.clients ? [{ label: 'Clients complétés', value: report.updated.clients }] : []),
    { label: 'Véhicules', value: created.tractors + created.trailers },
    { label: 'Déjà présents', value: report.skipped },
    { label: 'Erreurs', value: report.errors.length, alert: report.errors.length > 0 },
  ];

  return (
    <section aria-labelledby="import-summary-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <h3 id="import-summary-title" className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">
        {report.dryRun ? 'Ce qui sera créé' : 'Ce qui a été créé'}
      </h3>
      <ul aria-label="Résumé" className="grid grid-cols-2 sm:grid-cols-4">
        {items.map((item) => (
          <li
            key={item.label}
            className="flex flex-col border-b border-r border-slate-100 px-5 py-3 [&:nth-child(2n)]:border-r-0 sm:[&:nth-child(2n)]:border-r sm:[&:nth-child(4n)]:border-r-0"
          >
            <span className="text-xs font-medium text-slate-500">{item.label}</span>
            <span className={`mt-0.5 text-xl font-semibold tabular-nums ${item.alert ? 'text-red-700' : 'text-slate-900'}`}>{item.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Ligne du fichier sur téléphone et tablette : numéro de ligne, conteneur, statut, booking, client. */
function RowCard({ row, labels }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">Ligne {row.row}</p>
          <p className="break-all font-mono text-sm font-semibold text-slate-900">{row.container_number ?? '—'}</p>
        </div>
        <StatusBadge status={row.status} colorMap={ROW_COLORS} labelMap={labels} />
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-slate-500">Booking</dt>
        <dd className="min-w-0 break-words font-mono text-slate-800">{row.booking_number ?? '—'}</dd>
        <dt className="text-slate-500">Client</dt>
        <dd className="min-w-0 break-words text-slate-800">{row.client ?? '—'}</dd>
        <dt className="text-slate-500">Mouvement IN</dt>
        <dd className="text-slate-800">{row.movement ? 'Oui' : '—'}</dd>
      </dl>
      {row.message && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">{row.message}</p>}
    </article>
  );
}

// Cartes de filtrage des lignes : statut de chaque ligne du fichier (compatibles avec la recherche).
const ROW_FILTERS = [
  { status: 'new', previewLabel: 'À créer', resultLabel: 'Créées', tone: 'emerald', Icon: CheckCircleIcon },
  { status: 'existing', previewLabel: 'Déjà présentes', resultLabel: 'Déjà présentes', tone: 'slate', Icon: InfoIcon },
  { status: 'error', previewLabel: 'Erreurs', resultLabel: 'Erreurs', tone: 'red', Icon: AlertIcon },
];

const matches = (row, query) =>
  !query || [row.container_number, row.booking_number, row.client, String(row.row)].some((value) => value && value.toLowerCase().includes(query));

/**
 * Rapport d'un fichier de suivi Excel : résumé, points à vérifier, puis chaque ligne du fichier
 * filtrable par statut (cartes) et par recherche. `result` : { file, report } de l'analyse ou
 * de l'import (`report.dryRun`).
 */
export default function ExcelReport({ result }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');
  const { report } = result;
  const isResult = !report.dryRun;
  const labels = isResult ? RESULT_LABELS : PREVIEW_LABELS;
  const rows = report.rows ?? [];
  const counts = Object.fromEntries(ROW_FILTERS.map(({ status }) => [status, rows.filter((row) => row.status === status).length]));
  const search = query.trim().toLowerCase();
  const visibleRows = rows.filter((row) => (!statusFilter || row.status === statusFilter) && matches(row, search));

  const columns = [
    { key: 'row', label: 'Ligne' },
    { key: 'container_number', label: 'N° conteneur', render: (row) => <span className="font-mono">{row.container_number ?? '—'}</span> },
    { key: 'booking_number', label: 'Booking', render: (row) => <span className="font-mono">{row.booking_number ?? '—'}</span> },
    { key: 'client', label: 'Client', render: (row) => row.client ?? '—' },
    { key: 'status', label: 'Statut', render: (row) => <StatusBadge status={row.status} colorMap={ROW_COLORS} labelMap={labels} /> },
    { key: 'movement', label: 'Mouvement IN', render: (row) => (row.movement ? 'Oui' : '—') },
    { key: 'message', label: 'Détail', wrap: true, render: (row) => (row.message ? <span className="text-red-700">{row.message}</span> : null) },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">
        Feuille « {result.file.sheetName} », lignes {result.file.headerRow + 1} à {result.file.endRow}
        {result.file.ignoredBelow > 0 && ` · ${result.file.ignoredBelow} ligne(s) sous le tableau ignorée(s) (autres tableaux de la feuille).`}
      </p>

      <Summary report={report} />

      {report.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertIcon className="h-4 w-4 shrink-0 text-amber-700" />
            {plural(report.warnings.length, 'point', 'points')} à vérifier
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            {report.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-labelledby="import-rows-title" className="space-y-3">
        <h3 id="import-rows-title" className="text-base font-semibold text-slate-900">
          Lignes du fichier
        </h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            variant="kpi"
            label="Toutes les lignes"
            value={rows.length}
            hint={`Feuille « ${result.file.sheetName} »`}
            icon={<DocumentIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            active={!statusFilter}
            onClick={() => setStatusFilter('')}
          />
          {ROW_FILTERS.map(({ status, previewLabel, resultLabel, tone, Icon }) => (
            <StatCard
              key={status}
              variant="kpi"
              label={isResult ? resultLabel : previewLabel}
              value={counts[status]}
              hint={rows.length > 0 ? `${Math.round((counts[status] / rows.length) * 100)} % des lignes` : undefined}
              icon={<Icon className="h-4 w-4 sm:h-5 sm:w-5" />}
              tone={tone}
              active={statusFilter === status}
              onClick={() => setStatusFilter(statusFilter === status ? '' : status)}
            />
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <label htmlFor="import-rows-search" className="text-xs font-medium text-slate-600">
            Recherche
          </label>
          <div className="relative mt-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="import-rows-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Conteneur, booking, client…"
              className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`}
            />
          </div>
        </div>

        <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
          {visibleRows.length === rows.length ? plural(rows.length, 'ligne') : `${visibleRows.length} sur ${plural(rows.length, 'ligne')}`}
        </p>

        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
            <p className="text-sm text-slate-600">Aucune ligne ne correspond à ces filtres.</p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setQuery('');
              }}
              className={`${SECONDARY} mt-3`}
            >
              Effacer les filtres
            </button>
          </div>
        ) : (
          <>
            <div className="hidden lg:block">
              <Table columns={columns} data={visibleRows} emptyMessage="Aucune ligne." />
            </div>
            <ul aria-label="Lignes du fichier" className="grid gap-3 sm:grid-cols-2 lg:hidden">
              {visibleRows.map((row) => (
                <li key={row.row}>
                  <RowCard row={row} labels={labels} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
