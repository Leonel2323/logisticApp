import { useCallback, useState } from 'react';
import OriginLink from '../OriginLink';
import CardAction from '../CardAction';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import FilterBar from '../FilterBar';
import IconAction from '../IconAction';
import Pagination from '../Pagination';
import StatCard from '../StatCard';
import Table from '../Table';
import ShareFileDialog from './ShareFileDialog';
import {
  AlertIcon,
  CheckCircleIcon,
  ClockIcon,
  DocumentIcon,
  DownloadIcon,
  ResumeIcon,
  ShareIcon,
  SpreadsheetIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from '../icons';
import { useDeleteImportFile, useDownloadImportFile, useImportFileStats, useImportFiles, useUnshareImportFile } from '../../hooks/useImports';
import { useListParams, usePageClamp } from '../../hooks/useListParams';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/date';
import { PAGE_SIZES, readPagination, readText } from '../../utils/listParams';

const STATUSES = ['imported', 'analysed', 'failed'];
const SHARED_WITH_ME = 'moi';
const FILTER_FIELDS = [{ key: 'search', label: 'Recherche', type: 'text', placeholder: 'Nom du fichier…', grow: true }];

/** Filtres de l'historique lus dans l'URL, nettoyés (une URL modifiée à la main ne donne jamais un 400). */
function readFilters(searchParams) {
  const filters = {};
  const status = searchParams.get('status');
  if (STATUSES.includes(status)) filters.status = status;
  if (searchParams.get('partage') === SHARED_WITH_ME) filters.partage = SHARED_WITH_ME;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

/** Filtres de l'écran → paramètres de l'API. */
function toQuery({ partage, ...filters }) {
  return partage === SHARED_WITH_ME ? { ...filters, scope: 'shared' } : filters;
}

const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count > 1 ? pluralWord : word}`;

function formatSize(bytes) {
  const format = (value) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  if (bytes >= 1024 * 1024) return `${format(bytes / 1024 / 1024)} Mo`;
  return `${format(Math.max(bytes, 1) / 1024)} Ko`;
}

/** Vignette du type de fichier : tableur Excel (vert) ou PDF (rouge), avec son nom en clair. */
export function FileKindTile({ kind, size = 'md' }) {
  const excel = kind === 'excel';
  const Icon = excel ? SpreadsheetIcon : DocumentIcon;
  const box = size === 'sm' ? 'h-9 w-9 rounded-lg' : 'h-11 w-11 rounded-xl';
  return (
    <span
      className={`flex ${box} shrink-0 items-center justify-center ring-1 ring-inset ${
        excel ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' : 'bg-red-50 text-red-700 ring-red-600/20'
      }`}
      aria-hidden="true"
    >
      <Icon className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
    </span>
  );
}

const STATUS_BADGES = {
  imported: { label: 'Importé', Icon: CheckCircleIcon, className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' },
  analysed: { label: 'Non importé', Icon: ClockIcon, className: 'bg-amber-50 text-amber-800 ring-amber-600/20' },
  failed: { label: 'Échec de lecture', Icon: AlertIcon, className: 'bg-red-50 text-red-700 ring-red-600/20' },
};

/** État du fichier : toujours un mot et une icône (la couleur n'est jamais seule). */
export function FileStatusBadge({ status }) {
  const badge = STATUS_BADGES[status] ?? STATUS_BADGES.analysed;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${badge.className}`}>
      <badge.Icon className="h-3.5 w-3.5" />
      {badge.label}
    </span>
  );
}

/** Ce que l'import a donné (ou pourquoi le fichier n'a pas pu être lu). */
function FileOutcome({ file }) {
  if (file.status === 'failed') {
    return (
      <span className="line-clamp-2 text-red-700" title={file.error}>
        {file.error}
      </span>
    );
  }
  if (file.status === 'analysed') return <span className="text-slate-500">Aperçu prêt, en attente d’import</span>;
  if (file.kind === 'pdf' && file.result?.booking) {
    return (
      <span>
        Booking{' '}
        <OriginLink to={`/bookings/${file.result.booking.id}`} className="inline-flex min-h-6 items-center rounded font-mono font-medium text-slate-900 hover:underline">
          {file.result.booking.booking_number}
        </OriginLink>
      </span>
    );
  }
  const report = file.result?.report;
  if (!report) return <span className="text-slate-500">Importé</span>;
  const errors = report.errors?.length ?? 0;
  return (
    <span className="text-slate-700">
      {plural(report.created.bookings, 'booking')} · {plural(report.created.containers, 'conteneur')}
      {errors > 0 && <span className="text-red-700"> · {plural(errors, 'erreur')}</span>}
    </span>
  );
}

/** Avec qui le fichier est partagé, ou qui me l'a partagé. */
function SharingInfo({ file }) {
  if (file.shared_with_me) return <span className="text-slate-700">Partagé par {file.uploaded_by_name}</span>;
  const names = (file.shares ?? []).map((share) => share.full_name);
  if (names.length === 0) return <span className="text-slate-500">Non partagé</span>;
  const shown = names.slice(0, 2).join(', ');
  return (
    <span className="text-slate-700" title={names.join(', ')}>
      Avec {shown}
      {names.length > 2 && ` et ${plural(names.length - 2, 'autre')}`}
    </span>
  );
}

/** Actions permises sur un fichier, dans l'ordre d'usage. */
function fileActions(file, handlers) {
  const name = file.file_name;
  return [
    file.status === 'analysed' && { key: 'resume', label: `Reprendre l’import de ${name}`, text: 'Reprendre', tone: 'edit', Icon: ResumeIcon, onClick: () => handlers.onResume(file) },
    { key: 'download', label: `Télécharger ${name}`, text: 'Télécharger', tone: 'view', Icon: DownloadIcon, onClick: () => handlers.onDownload(file) },
    file.can_manage && { key: 'share', label: `Partager ${name}`, text: 'Partager', tone: 'assign', Icon: ShareIcon, onClick: () => handlers.onShare(file) },
    file.can_manage && { key: 'delete', label: `Supprimer ${name}`, text: 'Supprimer', tone: 'danger', Icon: TrashIcon, onClick: () => handlers.onDelete(file) },
    file.shared_with_me && !file.can_manage && {
      key: 'leave',
      label: `Retirer ${name} de ma liste`,
      text: 'Retirer',
      tone: 'warning',
      Icon: XIcon,
      onClick: () => handlers.onLeave(file),
    },
  ].filter(Boolean);
}

function FileCard({ file, handlers }) {
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <FileKindTile kind={file.kind} />
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{file.file_name}</p>
          <p className="text-xs text-slate-500">
            {file.kind === 'excel' ? 'Excel de suivi' : 'PDF de booking'} · {formatSize(file.size_bytes)}
          </p>
          <div className="mt-1.5">
            <FileStatusBadge status={file.status} />
          </div>
        </div>
      </div>
      <dl className="mt-4 flex-1 space-y-1.5 text-sm">
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-slate-500">Résultat</dt>
          <dd className="min-w-0">
            <FileOutcome file={file} />
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-slate-500">Téléversé</dt>
          <dd className="min-w-0 text-slate-700">
            le <time dateTime={file.created_at} className="tabular-nums">{formatDateTime(file.created_at)}</time> par {file.uploaded_by_name}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-24 shrink-0 text-slate-500">Partage</dt>
          <dd className="min-w-0">
            <SharingInfo file={file} />
          </dd>
        </div>
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 [&>*:last-child:nth-child(odd)]:col-span-2">
        {fileActions(file, handlers).map((action) => (
          <CardAction key={action.key} onClick={action.onClick} tone={action.tone} label={action.label} text={action.text} icon={<action.Icon className="h-4 w-4" />} />
        ))}
      </div>
    </article>
  );
}

function HistorySkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Chargement de l’historique" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
      <span className="sr-only">Chargement de l’historique…</span>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4" aria-hidden="true">
          <div className="h-11 w-11 rounded-xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/2 rounded bg-slate-200 motion-safe:animate-pulse" />
            <div className="h-3 w-1/3 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Historique des téléversements de la page d'import : chaque fichier analysé, son état et son
 * résultat, avec ses actions (reprendre, télécharger, partager, supprimer, retirer de ma liste).
 * Aucune de ces actions ne touche aux données déjà importées. Filtres, page et taille dans l'URL.
 * @param {{ currentUserId: number, isAdmin: boolean, onResume: (file: object) => void }} props
 */
export default function ImportHistory({ currentUserId, isAdmin, onResume }) {
  const { showToast } = useToast();
  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.status || filters.partage || filters.search);

  const { data, isLoading, isFetching, isError, error, refetch } = useImportFiles(toQuery(filters));
  const stats = useImportFileStats();
  const files = data?.files ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const download = useDownloadImportFile();
  const deleteFile = useDeleteImportFile();
  const unshare = useUnshareImportFile();
  const [shareTarget, setShareTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [dialogError, setDialogError] = useState(null);

  const kpi = stats.data;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleStatus = (status) => handleFilterChange('status', filters.status === status ? '' : status);

  const handlers = {
    onResume,
    onDownload: (file) => {
      if (!download.isPending) download.mutate(file);
    },
    onShare: setShareTarget,
    onDelete: (file) => {
      setDialogError(null);
      setDeleteTarget(file);
    },
    onLeave: (file) => {
      setDialogError(null);
      setLeaveTarget(file);
    },
  };

  const closeDialogs = useCallback(() => {
    setDeleteTarget(null);
    setLeaveTarget(null);
    setDialogError(null);
  }, []);

  function confirmDelete() {
    const file = deleteTarget;
    deleteFile.mutate(file.id, {
      onSuccess: () => {
        showToast(`Fichier « ${file.file_name} » supprimé. Les données importées sont conservées.`);
        closeDialogs();
      },
      onError: (err) => setDialogError(err.message || 'Suppression impossible. Réessayez.'),
    });
  }

  function confirmLeave() {
    const file = leaveTarget;
    unshare.mutate(
      { id: file.id, userId: currentUserId },
      {
        onSuccess: () => {
          showToast(`« ${file.file_name} » retiré de votre liste.`);
          closeDialogs();
        },
        onError: (err) => setDialogError(err.message || 'Retrait impossible. Réessayez.'),
      }
    );
  }

  const columns = [
    {
      key: 'file_name',
      label: 'Fichier',
      wrap: true,
      render: (file) => (
        <span className="flex min-w-0 items-center gap-3">
          <FileKindTile kind={file.kind} size="sm" />
          <span className="min-w-0">
            <span className="block max-w-xs break-words font-medium text-slate-900 [overflow-wrap:anywhere]">{file.file_name}</span>
            <span className="block text-xs text-slate-500">
              {file.kind === 'excel' ? 'Excel de suivi' : 'PDF de booking'} · {formatSize(file.size_bytes)}
            </span>
          </span>
        </span>
      ),
    },
    { key: 'status', label: 'État', render: (file) => <FileStatusBadge status={file.status} /> },
    { key: 'result', label: 'Résultat', wrap: true, render: (file) => <span className="block max-w-xs text-sm"><FileOutcome file={file} /></span> },
    {
      key: 'created_at',
      label: 'Téléversé',
      render: (file) => (
        <span className="block text-sm">
          <time dateTime={file.created_at} className="block tabular-nums text-slate-700">{formatDateTime(file.created_at)}</time>
          <span className="block text-xs text-slate-500">par {file.uploaded_by_name}</span>
        </span>
      ),
    },
    { key: 'sharing', label: 'Partage', wrap: true, render: (file) => <span className="block max-w-[12rem] text-sm"><SharingInfo file={file} /></span> },
    {
      key: 'actions',
      label: 'Actions',
      render: (file) => (
        <div className="-ml-2 flex items-center gap-1">
          {fileActions(file, handlers).map((action) => (
            <IconAction key={action.key} onClick={action.onClick} tone={action.tone} label={action.label} title={action.text}>
              <action.Icon className="h-4 w-4" />
            </IconAction>
          ))}
        </div>
      ),
    },
  ];

  return (
    <section aria-labelledby="history-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 border-t border-slate-200 pt-8">
        <div>
          <h2 id="history-title" className="text-lg font-semibold tracking-tight text-slate-900">
            Historique des téléversements
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin ? 'Tous les fichiers téléversés (vue administrateur).' : 'Vos fichiers et ceux qu’on vous a partagés.'} Télécharger, partager ou
            supprimer un fichier ne modifie jamais les données déjà importées.
          </p>
        </div>
        <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
          {isLoading ? '' : plural(pagination.total, 'fichier')}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <div className="col-span-2 flex md:col-span-4 xl:col-span-1 [&>*]:w-full">
          <StatCard
            variant="kpi"
            label="Tous"
            value={kpiValue(kpi?.total)}
            hint={kpi ? 'Fichiers visibles' : undefined}
            icon={<UploadIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={stats.isLoading}
            active={!filters.status && !filters.partage}
            onClick={() => updateParams({ status: '', partage: '', page: 1 })}
          />
        </div>
        <StatCard
          variant="kpi"
          label="Importés"
          value={kpiValue(kpi?.imported)}
          hint={kpi ? 'Données enregistrées' : undefined}
          icon={<CheckCircleIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
          tone="emerald"
          loading={stats.isLoading}
          active={filters.status === 'imported'}
          onClick={() => toggleStatus('imported')}
        />
        <StatCard
          variant="kpi"
          label="Non importés"
          value={kpiValue(kpi?.analysed)}
          hint={kpi ? 'Aperçu à reprendre' : undefined}
          icon={<ClockIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
          tone="amber"
          loading={stats.isLoading}
          active={filters.status === 'analysed'}
          onClick={() => toggleStatus('analysed')}
        />
        <StatCard
          variant="kpi"
          label="Échecs de lecture"
          value={kpiValue(kpi?.failed)}
          hint={kpi ? 'Fichiers illisibles' : undefined}
          icon={<AlertIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
          tone="red"
          loading={stats.isLoading}
          active={filters.status === 'failed'}
          onClick={() => toggleStatus('failed')}
        />
        <StatCard
          variant="kpi"
          label="Partagés avec moi"
          value={kpiValue(kpi?.shared_with_me)}
          hint={kpi ? 'Par d’autres comptes' : undefined}
          icon={<ShareIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
          tone="violet"
          loading={stats.isLoading}
          active={filters.partage === SHARED_WITH_ME}
          onClick={() => handleFilterChange('partage', filters.partage ? '' : SHARED_WITH_ME)}
        />
      </div>
      {stats.isError && (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-red-700">
          Indicateurs indisponibles pour le moment.
          <button type="button" onClick={() => stats.refetch()} className="min-h-11 cursor-pointer rounded font-medium underline underline-offset-2 sm:min-h-6">
            Réessayer
          </button>
        </p>
      )}

      <FilterBar fields={FILTER_FIELDS} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />

      {isError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error?.message || 'Impossible de charger l’historique.'}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            Réessayer
          </button>
        </div>
      ) : isLoading ? (
        <HistorySkeleton />
      ) : files.length === 0 ? (
        <EmptyState
          title="Aucun fichier"
          hasFilters={hasFilters}
          filteredMessage="Aucun fichier ne correspond à ces filtres. Essayez un autre nom ou un autre état."
          emptyMessage="Les fichiers que vous analysez apparaissent ici, avec leur résultat."
          readOnlyMessage="Les fichiers que vous analysez apparaissent ici, avec leur résultat."
          onReset={resetFilters}
          icon={<UploadIcon className="h-6 w-6" />}
        />
      ) : (
        <div aria-busy={isFetching} className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
          <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
            <Table columns={columns} data={files} emptyMessage="Aucun fichier." />
          </div>
          <ul aria-label="Fichiers téléversés" className="grid gap-3 sm:grid-cols-2 xl:hidden">
            {files.map((file) => (
              <li key={file.id}>
                <FileCard file={file} handlers={handlers} />
              </li>
            ))}
          </ul>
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

      <ShareFileDialog open={Boolean(shareTarget)} file={shareTarget} onClose={() => setShareTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce fichier ?"
        message={
          deleteTarget
            ? `« ${deleteTarget.file_name} » sera supprimé de l’historique, pour vous et pour les comptes avec qui il est partagé. Les données déjà importées depuis ce fichier sont conservées.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteFile.isPending}
        error={dialogError}
        onConfirm={confirmDelete}
        onCancel={closeDialogs}
      />
      <ConfirmDialog
        open={Boolean(leaveTarget)}
        title="Retirer ce fichier de votre liste ?"
        message={leaveTarget ? `Vous n’aurez plus accès à « ${leaveTarget.file_name} ». Son auteur peut vous le partager de nouveau.` : ''}
        confirmLabel="Retirer de ma liste"
        loadingLabel="Retrait…"
        loading={unshare.isPending}
        error={dialogError}
        onConfirm={confirmLeave}
        onCancel={closeDialogs}
      />
    </section>
  );
}
