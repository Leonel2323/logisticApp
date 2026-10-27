import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import CardAction from '../components/CardAction';
import EmptyState from '../components/EmptyState';
import FilterBar from '../components/FilterBar';
import IconAction from '../components/IconAction';
import Modal from '../components/Modal';
import StatCard from '../components/StatCard';
import {
  CheckCircleIcon,
  ClockIcon,
  LockIcon,
  LogOutIcon,
  PencilIcon,
  ShieldIcon,
  UndoIcon,
  UserPlusIcon,
  UsersIcon,
} from '../components/icons';
import Pagination from '../components/Pagination';
import Table from '../components/Table';
import { CreateUserDialog, EditUserDialog, ResetPasswordDialog } from '../components/UserDialogs';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useUpdateUser, useUserStats, useUsers } from '../hooks/useUsers';
import { initials, ROLE_VALUES, roleLabel } from '../utils/access';
import { PAGE_SIZES, readPagination, readText } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

// Le statut se choisit par les cartes ; recherche et rôle dans la barre de filtres.
// Fonction : les libellés des rôles suivent la langue en cours.
const filterFields = () => [
  { key: 'search', label: 'Recherche', type: 'text', placeholder: 'Nom ou adresse e-mail…', primary: true, grow: true },
  {
    key: 'role',
    label: 'Rôle',
    type: 'select',
    options: ROLE_VALUES.map((value) => ({ value, label: roleLabel(value) })),
    placeholder: 'Tous les rôles',
  },
];

// « Mot de passe temporaire » : valeur de l'URL (?mot_de_passe=temporaire).
const TEMPORARY = 'temporaire';

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne provoque jamais un 400
 * (rôle inconnu, statut absurde, taille hors liste…).
 */
function readFilters(searchParams) {
  const filters = {};
  const role = searchParams.get('role');
  if (ROLE_VALUES.includes(role)) filters.role = role;
  const isActive = searchParams.get('is_active');
  if (isActive === 'true' || isActive === 'false') filters.is_active = isActive;
  if (searchParams.get('mot_de_passe') === TEMPORARY) filters.mot_de_passe = TEMPORARY;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

/** Filtres de l'écran → paramètres de l'API. */
function toQuery({ mot_de_passe: password, ...filters }) {
  return password === TEMPORARY ? { ...filters, must_change_password: true } : filters;
}

const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % des comptes` : undefined);
const countLabel = (total) => `${total} compte${total > 1 ? 's' : ''}`;

function Badge({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
    emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-900 ring-amber-200',
    red: 'bg-red-50 text-red-800 ring-red-200',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${tones[tone]}`}>{children}</span>;
}

/**
 * Compte sur mobile : identité, rôle et états en badges, actions en pied de carte (cibles 44 px).
 * Mêmes actions et mêmes noms accessibles que le tableau ; on ne se désactive jamais soi-même.
 */
function UserCard({ account, self, canManage, reactivating, onEdit, onReset, onDeactivate, onReactivate }) {
  const name = account.full_name;
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3 pb-4">
        <span
          aria-hidden="true"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${
            account.is_active ? 'bg-gradient-to-br from-slate-800 to-slate-950 text-white' : 'bg-slate-200 text-slate-500'
          }`}
        >
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 break-words font-semibold text-slate-900">
              {name}
              {self && <span className="font-normal text-slate-500"> (vous)</span>}
            </p>
            {account.is_active ? <Badge tone="emerald">Actif</Badge> : <Badge>Désactivé</Badge>}
          </div>
          <p className="break-all text-sm text-slate-600">{account.email}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
              <ShieldIcon className="h-3.5 w-3.5 text-slate-500" />
              {roleLabel(account.role)}
            </span>
            {account.can_import && <Badge tone="emerald">Import délégué</Badge>}
            {account.must_change_password && <Badge tone="amber">Mot de passe temporaire</Badge>}
          </div>
        </div>
      </div>

      {canManage && (
        <div className="mt-auto grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 [&>*:last-child:nth-child(odd)]:col-span-2">
          <CardAction tone="edit" onClick={() => onEdit(account)} label={`Modifier le compte de ${name}`} text="Modifier" icon={<PencilIcon className="h-4 w-4" />} />
          <CardAction
            tone="neutral"
            onClick={() => onReset(account)}
            label={`Réinitialiser le mot de passe de ${name}`}
            text="Mot de passe"
            icon={<LockIcon className="h-4 w-4" />}
          />
          {!self &&
            (account.is_active ? (
              <CardAction
                tone="danger"
                onClick={() => onDeactivate(account)}
                label={`Désactiver le compte de ${name}`}
                text="Désactiver"
                icon={<LogOutIcon className="h-4 w-4" />}
              />
            ) : (
              <CardAction
                tone="assign"
                onClick={() => !reactivating && onReactivate(account)}
                label={`Réactiver le compte de ${name}`}
                text="Réactiver"
                icon={<UndoIcon className="h-4 w-4" />}
              />
            ))}
        </div>
      )}
    </article>
  );
}

// Squelette à la forme du contenu : rien ne saute à l'arrivée des comptes.
function UsersSkeleton() {
  const rows = Array.from({ length: 5 }, (_, index) => index);
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des comptes">
      <span className="sr-only">Chargement des comptes…</span>
      <div className="hidden overflow-hidden rounded-lg border border-slate-200 bg-white xl:block" aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className="h-9 w-9 rounded-lg bg-slate-200 motion-safe:animate-pulse" />
            <div className="w-48 space-y-1.5">
              <div className={`h-4 w-36 ${bar}`} />
              <div className="h-3 w-44 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className={`h-4 w-24 ${bar}`} />
            <div className="h-5 w-16 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            <div className="ml-auto h-8 w-48 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:hidden" aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="h-11 w-11 rounded-xl bg-slate-200 motion-safe:animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className={`h-4 w-2/3 ${bar}`} />
                <div className="h-3 w-4/5 rounded bg-slate-100 motion-safe:animate-pulse" />
                <div className="h-5 w-24 rounded-full bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Confirmation de désactivation ; le refus du serveur (dernier admin…) s'affiche sur place. */
function DeactivateDialog({ user, onClose }) {
  const updateUser = useUpdateUser();
  const [error, setError] = useState(null);

  async function confirm() {
    setError(null);
    try {
      await updateUser.mutateAsync({ id: user.id, data: { is_active: false }, successMessage: `Compte de ${user.full_name} désactivé.` });
      onClose();
    } catch (err) {
      setError(err?.message || 'Le compte n’a pas pu être désactivé. Réessayez.');
    }
  }

  return (
    <Modal
      open={Boolean(user)}
      title="Désactiver le compte ?"
      description={
        user
          ? `${user.full_name} ne pourra plus se connecter, immédiatement. Son historique est conservé et le compte pourra être réactivé.`
          : ''
      }
      onClose={onClose}
      busy={updateUser.isPending}
    >
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onClose}
          disabled={updateUser.isPending}
          className="min-h-11 rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-60"
        >
          Retour
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={updateUser.isPending}
          className="min-h-11 rounded-lg bg-red-700 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          {updateUser.isPending ? 'Désactivation…' : 'Désactiver'}
        </button>
      </div>
    </Modal>
  );
}

export default function UsersAdmin() {
  // S'abonne à la langue : les libellés des rôles (filtre, badges) se redessinent quand elle change.
  useTranslation('common');
  const { user: currentUser, can } = useAuth();
  const { showToast } = useToast();
  const canManage = can('users:update');
  const canCreate = can('users:create');
  const [dialog, setDialog] = useState(null); // { type: 'create' | 'edit' | 'reset' | 'deactivate', user? }
  const updateUser = useUpdateUser();

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.role || filters.is_active || filters.mot_de_passe || filters.search);

  const { data, isLoading, isFetching, isError, error, refetch } = useUsers(toQuery(filters));
  const stats = useUserStats();
  const users = data?.users ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  // Cartes : tous les comptes (pas la page filtrée). Statut et mot de passe temporaire se
  // combinent entre eux et avec la recherche et le rôle.
  const kpi = stats.data;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleStatus = (value) => handleFilterChange('is_active', filters.is_active === value ? '' : value);
  const toggleTemporary = () => handleFilterChange('mot_de_passe', filters.mot_de_passe ? '' : TEMPORARY);
  const showAll = () => updateParams({ is_active: '', mot_de_passe: '', page: 1 });

  async function reactivate(user) {
    // Double appui : une seule réactivation.
    if (updateUser.isPending) return;
    try {
      await updateUser.mutateAsync({ id: user.id, data: { is_active: true }, successMessage: `Compte de ${user.full_name} réactivé.` });
    } catch (err) {
      showToast(err?.message || 'Le compte n’a pas pu être réactivé.', 'error');
    }
  }

  const close = () => setDialog(null);
  const openCreate = () => setDialog({ type: 'create' });

  const columns = [
    {
      key: 'full_name',
      label: 'Compte',
      wrap: true,
      render: (row) => {
        const self = row.id === currentUser?.id;
        return (
          <span className="flex min-w-0 items-center gap-3 text-left">
            <span
              aria-hidden="true"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                row.is_active ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-500'
              }`}
            >
              {initials(row.full_name)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium text-slate-900">
                {row.full_name}
                {self && <span className="font-normal text-slate-500"> (vous)</span>}
              </span>
              <span className="truncate text-xs text-slate-500">{row.email}</span>
            </span>
          </span>
        );
      },
    },
    {
      key: 'role',
      label: 'Rôle',
      render: (row) => (
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
          <ShieldIcon className="h-3.5 w-3.5 text-slate-500" />
          {roleLabel(row.role)}
        </span>
      ),
    },
    {
      key: 'can_import',
      label: 'Import',
      render: (row) => (row.can_import ? <Badge tone="emerald">Import délégué</Badge> : <span className="text-slate-500">—</span>),
    },
    {
      key: 'is_active',
      label: 'Statut',
      render: (row) => (
        <span className="flex flex-wrap gap-1.5">
          {row.is_active ? <Badge tone="emerald">Actif</Badge> : <Badge>Désactivé</Badge>}
          {row.must_change_password && <Badge tone="amber">Mot de passe temporaire</Badge>}
        </span>
      ),
    },
  ];

  if (canManage) {
    columns.push({
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        const self = row.id === currentUser?.id;
        const name = row.full_name;
        return (
          <div className="-ml-2 flex items-center gap-1">
            <IconAction onClick={() => setDialog({ type: 'edit', user: row })} tone="edit" label={`Modifier le compte de ${name}`} title="Modifier">
              <PencilIcon className="h-4 w-4" />
            </IconAction>
            <IconAction
              onClick={() => setDialog({ type: 'reset', user: row })}
              tone="neutral"
              label={`Réinitialiser le mot de passe de ${name}`}
              title="Mot de passe"
            >
              <LockIcon className="h-4 w-4" />
            </IconAction>
            {!self &&
              (row.is_active ? (
                <IconAction
                  onClick={() => setDialog({ type: 'deactivate', user: row })}
                  tone="danger"
                  label={`Désactiver le compte de ${name}`}
                  title="Désactiver"
                >
                  <LogOutIcon className="h-4 w-4" />
                </IconAction>
              ) : (
                <IconAction onClick={() => reactivate(row)} tone="assign" label={`Réactiver le compte de ${name}`} title="Réactiver">
                  <UndoIcon className="h-4 w-4" />
                </IconAction>
              ))}
          </div>
        );
      },
    });
  }

  const cardActions = {
    onEdit: (row) => setDialog({ type: 'edit', user: row }),
    onReset: (row) => setDialog({ type: 'reset', user: row }),
    onDeactivate: (row) => setDialog({ type: 'deactivate', user: row }),
    onReactivate: reactivate,
  };

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Comptes utilisateurs</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-20 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{countLabel(pagination.total)}</span>
                <span className="hidden sm:inline"> · accès à l’application, rôles et mots de passe</span>
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
          >
            <UserPlusIcon className="h-4 w-4" />
            Nouveau compte
          </button>
        )}
      </header>

      <section aria-label="Indicateurs des comptes" className="mt-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            variant="kpi"
            label="Total"
            value={kpiValue(kpi?.total)}
            hint={kpi ? `${kpi.import_delegated} avec import délégué` : undefined}
            icon={<UsersIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={stats.isLoading}
            active={!filters.is_active && !filters.mot_de_passe}
            onClick={showAll}
          />
          <StatCard
            variant="kpi"
            label="Actifs"
            value={kpiValue(kpi?.active)}
            hint={kpi ? share(kpi.active, kpi.total) : undefined}
            icon={<CheckCircleIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={stats.isLoading}
            active={filters.is_active === 'true'}
            onClick={() => toggleStatus('true')}
          />
          <StatCard
            variant="kpi"
            label="Désactivés"
            value={kpiValue(kpi?.inactive)}
            hint={kpi ? 'Ne peuvent plus se connecter' : undefined}
            icon={<LogOutIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="red"
            loading={stats.isLoading}
            active={filters.is_active === 'false'}
            onClick={() => toggleStatus('false')}
          />
          <StatCard
            variant="kpi"
            label="Mot de passe temporaire"
            value={kpiValue(kpi?.temporary_password)}
            hint={kpi ? 'À changer à la connexion' : undefined}
            icon={<ClockIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="amber"
            loading={stats.isLoading}
            active={Boolean(filters.mot_de_passe)}
            onClick={toggleTemporary}
          />
        </div>
        {stats.isError && (
          <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-red-700">
            Indicateurs indisponibles pour le moment.
            <button
              type="button"
              onClick={() => stats.refetch()}
              className={`min-h-11 cursor-pointer rounded font-medium underline underline-offset-2 hover:text-red-800 sm:min-h-6 ${FOCUS_RING}`}
            >
              Réessayer
            </button>
          </p>
        )}
      </section>

      <div className="mt-4">
        <FilterBar fields={filterFields()} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label="Liste des comptes" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les comptes.'}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              Réessayer
            </button>
          </div>
        ) : isLoading ? (
          <UsersSkeleton />
        ) : users.length === 0 ? (
          <EmptyState
            title="Aucun compte trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun compte ne correspond à ces filtres. Essayez un autre nom, un autre rôle ou un autre statut."
            emptyMessage="Créez le premier compte : la personne choisira son mot de passe à sa première connexion."
            readOnlyMessage="Aucun compte n'est encore enregistré."
            createLabel="Créer un compte"
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1280 px, menu latéral compris) : tableau ; en dessous, cartes. */}
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={users} emptyMessage="Aucun compte trouvé." />
              </div>
              <ul aria-label="Comptes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {users.map((row) => (
                  <li key={row.id}>
                    <UserCard
                      account={row}
                      self={row.id === currentUser?.id}
                      canManage={canManage}
                      reactivating={updateUser.isPending}
                      {...cardActions}
                    />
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

      <CreateUserDialog open={dialog?.type === 'create'} onClose={close} />
      <EditUserDialog
        open={dialog?.type === 'edit'}
        user={dialog?.type === 'edit' ? dialog.user : null}
        isSelf={dialog?.user?.id === currentUser?.id}
        onClose={close}
      />
      <ResetPasswordDialog open={dialog?.type === 'reset'} user={dialog?.type === 'reset' ? dialog.user : null} onClose={close} />
      {dialog?.type === 'deactivate' && <DeactivateDialog user={dialog.user} onClose={close} />}
    </div>
  );
}
