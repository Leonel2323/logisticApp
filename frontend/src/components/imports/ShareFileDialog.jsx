import { useEffect, useId, useRef, useState } from 'react';
import Modal from '../Modal';
import { CheckIcon, SearchIcon, ShareIcon, UsersIcon, XIcon } from '../icons';
import { useImportRecipients, useShareImportFile, useUnshareImportFile } from '../../hooks/useImports';
import { useToast } from '../../context/ToastContext';
import { initials, roleLabel } from '../../utils/access';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;

function Avatar({ name }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/**
 * Partage d'un fichier d'import avec des comptes ayant accès à l'import (auteur ou admin).
 * Les comptes déjà destinataires sont listés (et retirables) ; le serveur reste juge.
 * @param {{ open: boolean, file: object|null, onClose: () => void }} props
 */
export default function ShareFileDialog({ open, file, onClose }) {
  const ids = useId();
  const searchRef = useRef(null);
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [shares, setShares] = useState([]);
  const [error, setError] = useState(null);

  const recipients = useImportRecipients(query, { enabled: open });
  const share = useShareImportFile();
  const unshare = useUnshareImportFile();
  const busy = share.isPending || unshare.isPending;

  // Chaque ouverture repart de l'état du fichier.
  useEffect(() => {
    if (open && file) {
      setQuery('');
      setSelected(new Set());
      setShares(file.shares ?? []);
      setError(null);
    }
  }, [open, file]);

  if (!file) return null;

  const sharedIds = new Set(shares.map((item) => item.user_id));
  const accounts = (recipients.data ?? []).filter((account) => account.id !== file.uploaded_by);
  const toggle = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function submit(event) {
    event.preventDefault();
    setError(null);
    if (selected.size === 0) {
      setError('Choisissez au moins un compte.');
      searchRef.current?.focus();
      return;
    }
    share.mutate(
      { id: file.id, userIds: [...selected] },
      {
        onSuccess: (updated) => {
          showToast(`Fichier « ${file.file_name} » partagé avec ${selected.size} compte${selected.size > 1 ? 's' : ''}.`);
          setShares(updated.shares ?? []);
          setSelected(new Set());
          onClose();
        },
        onError: (err) => setError(err.message || 'Partage impossible. Réessayez.'),
      }
    );
  }

  function remove(recipient) {
    setError(null);
    unshare.mutate(
      { id: file.id, userId: recipient.user_id },
      {
        onSuccess: () => {
          setShares((current) => current.filter((item) => item.user_id !== recipient.user_id));
          showToast(`${recipient.full_name} n’a plus accès à « ${file.file_name} ».`);
        },
        onError: (err) => setError(err.message || 'Retrait impossible. Réessayez.'),
      }
    );
  }

  return (
    <Modal
      open={open}
      title={`Partager « ${file.file_name} »`}
      description="Les comptes choisis pourront voir, télécharger et importer ce fichier. Seuls les comptes ayant accès à l’import sont proposés."
      onClose={onClose}
      busy={busy}
      initialFocusRef={searchRef}
      size="lg"
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        {shares.length > 0 && (
          <section aria-labelledby={`${ids}-current`}>
            <h3 id={`${ids}-current`} className="text-sm font-semibold text-slate-900">
              Déjà partagé avec
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
              {shares.map((recipient) => (
                <li key={recipient.user_id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={recipient.full_name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{recipient.full_name}</span>
                    <span className="block truncate text-xs text-slate-500">{recipient.email}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(recipient)}
                    disabled={busy}
                    aria-label={`Retirer l’accès de ${recipient.full_name}`}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9 ${FOCUS_RING}`}
                  >
                    <XIcon className="h-4 w-4" />
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby={`${ids}-add`} className="space-y-2">
          <h3 id={`${ids}-add`} className="text-sm font-semibold text-slate-900">
            Ajouter des comptes
          </h3>
          <label htmlFor={`${ids}-search`} className="sr-only">
            Rechercher un compte
          </label>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              ref={searchRef}
              id={`${ids}-search`}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher un nom ou une adresse e-mail…"
              className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`}
            />
          </div>

          {recipients.isError ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
              Impossible de charger les comptes.{' '}
              <button type="button" onClick={() => recipients.refetch()} className="font-medium underline underline-offset-2">
                Réessayer
              </button>
            </p>
          ) : recipients.isLoading ? (
            <div role="status" aria-label="Chargement des comptes" className="space-y-2">
              {[0, 1, 2].map((row) => (
                <div key={row} className="h-14 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
              ))}
            </div>
          ) : accounts.length === 0 ? (
            <div className="flex flex-col items-center rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
                <UsersIcon className="h-5 w-5" />
              </span>
              <p className="mt-2 text-sm text-slate-600">
                {query.trim()
                  ? 'Aucun compte ayant accès à l’import ne correspond.'
                  : 'Aucun autre compte n’a accès à l’import. Un administrateur peut déléguer l’import à un superviseur depuis la page Comptes.'}
              </p>
            </div>
          ) : (
            <fieldset>
              <legend className="sr-only">Comptes avec qui partager</legend>
              <ul className="max-h-72 space-y-1 overflow-y-auto rounded-lg p-1 ring-1 ring-slate-200">
                {accounts.map((account) => {
                  const already = sharedIds.has(account.id);
                  const checked = already || selected.has(account.id);
                  const inputId = `${ids}-account-${account.id}`;
                  return (
                    <li key={account.id}>
                      <label
                        htmlFor={inputId}
                        className={`flex min-h-14 items-center gap-3 rounded-md px-2 py-1.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-slate-400 ${
                          already ? 'cursor-default opacity-70' : 'cursor-pointer hover:bg-slate-50'
                        } ${selected.has(account.id) ? 'bg-slate-50' : ''}`}
                      >
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={checked}
                          disabled={already || busy}
                          onChange={() => toggle(account.id)}
                          className="h-4 w-4 shrink-0 accent-slate-900"
                        />
                        <Avatar name={account.full_name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{account.full_name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {roleLabel(account.role)} · {account.email}
                          </span>
                          {/* Téléphone : sous le nom, jamais coupé au bord de la fenêtre. */}
                          {already && (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 sm:hidden">
                              <CheckIcon className="h-3.5 w-3.5" />
                              Déjà partagé
                            </span>
                          )}
                        </span>
                        {already && (
                          <span className="hidden shrink-0 items-center gap-1 text-xs font-medium text-emerald-700 sm:inline-flex">
                            <CheckIcon className="h-3.5 w-3.5" />
                            Déjà partagé
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          <p className="text-sm text-slate-500 sm:mr-auto" aria-live="polite">
            {selected.size === 0 ? 'Aucun compte choisi' : `${selected.size} compte${selected.size > 1 ? 's' : ''} choisi${selected.size > 1 ? 's' : ''}`}
          </p>
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            <XIcon className="h-4 w-4" />
            Fermer
          </button>
          <button type="submit" disabled={busy || selected.size === 0} className={PRIMARY}>
            <ShareIcon className="h-4 w-4" />
            {share.isPending ? 'Partage…' : 'Partager'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
