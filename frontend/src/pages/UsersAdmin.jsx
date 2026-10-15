import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import CardAction from '../components/CardAction';
import Modal from '../components/Modal';
import { LockIcon, LogOutIcon, PencilIcon, ShieldIcon, UndoIcon, UserPlusIcon, UsersIcon } from '../components/icons';
import Pagination from '../components/Pagination';
import Table from '../components/Table';
import { CreateUserDialog, EditUserDialog, ResetPasswordDialog } from '../components/UserDialogs';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useUpdateUser, useUsers } from '../hooks/useUsers';
import { initials, ROLE_LABELS, roleLabel } from '../utils/access';

const LIMIT = 20;
const SELECT =
  'min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:text-sm';
const ACTION =
  'inline-flex min-h-11 items-center rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2';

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
  const { user: currentUser, can } = useAuth();
  const { showToast } = useToast();
  const canManage = can('users:update');
  const canCreate = can('users:create');
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialog, setDialog] = useState(null); // { type: 'create' | 'edit' | 'reset' | 'deactivate', user? }
  const updateUser = useUpdateUser();

  // Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne provoque jamais un 400.
  const filters = useMemo(() => {
    const page = Number(searchParams.get('page'));
    const result = { page: Number.isInteger(page) && page > 0 ? page : 1, limit: LIMIT };
    const role = searchParams.get('role');
    const isActive = searchParams.get('is_active');
    if (role && role in ROLE_LABELS) result.role = role;
    if (isActive === 'true' || isActive === 'false') result.is_active = isActive;
    return result;
  }, [searchParams]);
  const hasFilters = Boolean(filters.role || filters.is_active);

  const { data, isLoading, isError, error, refetch } = useUsers(filters);
  const users = data?.users ?? [];
  const total = data?.pagination?.total ?? 0;

  function updateParams(patch) {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') next.delete(key);
      else next.set(key, String(value));
    });
    setSearchParams(next);
  }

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
    { key: 'role', label: 'Rôle', render: (row) => roleLabel(row.role) },
    {
      key: 'can_import',
      label: 'Import Excel',
      render: (row) => (row.can_import ? <Badge tone="emerald">Import délégué</Badge> : <span className="text-slate-400">—</span>),
    },
    {
      key: 'is_active',
      label: 'Statut',
      render: (row) => (
        <span className="flex flex-wrap justify-end gap-1.5 md:justify-start">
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
        return (
          <span className="flex flex-wrap justify-end gap-1 md:justify-start">
            <button
              type="button"
              onClick={() => setDialog({ type: 'edit', user: row })}
              aria-label={`Modifier le compte de ${row.full_name}`}
              className={`${ACTION} text-slate-700 hover:bg-slate-100 focus-visible:ring-slate-400`}
            >
              Modifier
            </button>
            <button
              type="button"
              onClick={() => setDialog({ type: 'reset', user: row })}
              aria-label={`Réinitialiser le mot de passe de ${row.full_name}`}
              className={`${ACTION} text-slate-700 hover:bg-slate-100 focus-visible:ring-slate-400`}
            >
              Mot de passe
            </button>
            {!self &&
              (row.is_active ? (
                <button
                  type="button"
                  onClick={() => setDialog({ type: 'deactivate', user: row })}
                  aria-label={`Désactiver le compte de ${row.full_name}`}
                  className={`${ACTION} text-red-700 hover:bg-red-50 focus-visible:ring-red-400`}
                >
                  Désactiver
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => reactivate(row)}
                  disabled={updateUser.isPending}
                  aria-label={`Réactiver le compte de ${row.full_name}`}
                  className={`${ACTION} text-emerald-800 hover:bg-emerald-50 focus-visible:ring-emerald-500 disabled:opacity-60`}
                >
                  Réactiver
                </button>
              ))}
          </span>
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
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Comptes utilisateurs</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-20 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{`${total} compte${total > 1 ? 's' : ''}`}</span>
                <span className="hidden sm:inline"> · accès à l’application, rôles et mots de passe</span>
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setDialog({ type: 'create' })}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 sm:w-auto"
          >
            <UserPlusIcon className="h-4 w-4" />
            Nouveau compte
          </button>
        )}
      </div>

      {/* Mobile : les deux filtres côte à côte, sur toute la largeur. */}
      <div className="mt-4 grid grid-cols-2 items-end gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 sm:flex sm:flex-wrap">
        <div className="flex flex-col gap-1">
          <label htmlFor="filtre-role" className="text-xs font-medium text-slate-600">
            Rôle
          </label>
          <select
            id="filtre-role"
            value={filters.role ?? ''}
            onChange={(event) => updateParams({ role: event.target.value, page: 1 })}
            className={SELECT}
          >
            <option value="">Tous</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="filtre-statut" className="text-xs font-medium text-slate-600">
            Statut
          </label>
          <select
            id="filtre-statut"
            value={filters.is_active ?? ''}
            onChange={(event) => updateParams({ is_active: event.target.value, page: 1 })}
            className={SELECT}
          >
            <option value="">Tous</option>
            <option value="true">Actifs</option>
            <option value="false">Désactivés</option>
          </select>
        </div>
      </div>

      <div className="mt-4">
        {isError ? (
          <div className="rounded-xl bg-red-50 p-6 text-center ring-1 ring-red-200">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les comptes.'}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 min-h-11 rounded-lg px-4 text-sm font-medium text-red-700 ring-1 ring-red-300 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              Réessayer
            </button>
          </div>
        ) : isLoading ? (
          <UsersSkeleton />
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
              <UsersIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-sm text-slate-600">{hasFilters ? 'Aucun compte ne correspond à ces filtres.' : 'Aucun compte pour le moment.'}</p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="mt-4 min-h-11 cursor-pointer rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                Effacer les filtres
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Grand écran (≥ 1280 px, menu latéral compris) : tableau ; en dessous, cartes compactes
                (le tableau déborderait de son cadre). */}
            <div className="hidden xl:block">
              <Table columns={columns} data={users} emptyMessage="Aucun compte ne correspond à ces filtres." />
            </div>
            <ul aria-label="Comptes" className="grid gap-3 sm:grid-cols-2 xl:hidden">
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
            <Pagination page={filters.page} limit={LIMIT} total={total} onPageChange={(page) => updateParams({ page })} />
          </>
        )}
      </div>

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
