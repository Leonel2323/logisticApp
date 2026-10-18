import { Link } from 'react-router-dom';
import ConfirmDialog from '../ConfirmDialog';
import LeaveDialog from './LeaveDialog';
import { DraftsBanner } from '../DraftsNotice';
import { AlertIcon, BookmarkIcon, CheckIcon, InfoIcon, XIcon } from '../icons';
import { formatDateTime } from '../../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Présentation commune des pages de formulaire : fil d'Ariane, en-tête avec
 * Annuler, récapitulatif des erreurs, erreur générale, champs figés pendant
 * l'envoi, pied (Annuler / bouton principal), confirmation d'abandon.
 *
 * @param {Object} props
 * @param {ReturnType<import('../../hooks/useEntityForm').useEntityForm>} props.form
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb - Dernier élément : la page courante ;
 *   `state` : état transmis à la page (ex. l'origine d'une fiche).
 * @param {string} props.legend - Nom accessible du groupe de champs.
 * @param {string} props.submitLabel
 * @param {string} props.savingLabel
 * @param {string} props.leaveMessage - « Les informations saisies … seront perdues. »
 * @param {string} [props.subject='cette fiche'] - Création avec brouillon : « ce booking »…
 */
export default function FormLayout({ form, title, description, breadcrumb, legend, submitLabel, savingLabel, leaveMessage, subject = 'cette fiche', children }) {
  const { isSaving, submitError, errorEntries, fieldLabels, summaryRef, submitErrorRef, methods, handleCancel, onSubmit, focusField, draft } = form;
  const submitCount = methods.formState.submitCount;

  return (
    <div className="mx-auto max-w-4xl">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <ol className="flex flex-wrap items-center gap-x-2">
          {breadcrumb.map((item, index) => (
            <li key={`${index}-${item.label}`} className="flex min-w-0 items-center gap-x-2">
              {index > 0 && (
                <span className="text-slate-400" aria-hidden="true">
                  /
                </span>
              )}
              {item.to ? (
                <Link to={item.to} state={item.state} className={`inline-flex min-h-6 items-center rounded break-words text-slate-500 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
                  {item.label}
                </Link>
              ) : (
                <span className="break-words text-slate-700" aria-current="page">
                  {item.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <header className="mt-2 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
          {draft?.id && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
              <BookmarkIcon className="h-3.5 w-3.5" />
              Brouillon{draft.savedAt ? ` · enregistré le ${formatDateTime(draft.savedAt)}` : ''}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleCancel}
          className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
        >
          <XIcon className="h-4 w-4" />
          Annuler
        </button>
      </header>

      {draft?.missing && !draft.id && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <InfoIcon className="mt-0.5 h-4 w-4 text-slate-500" />
          Ce brouillon n’existe plus (déjà utilisé ou supprimé) : le formulaire ci-dessous est vierge.
        </p>
      )}
      {/* Nouvelle saisie : rappel discret des brouillons en attente, replié par défaut. */}
      {draft && !draft.id && <DraftsBanner resource={draft.resource} />}

      <form noValidate onSubmit={onSubmit} className="mt-6">
        {submitCount > 0 && errorEntries.length > 0 && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            aria-labelledby="form-errors-title"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <div className="flex gap-3">
              <AlertIcon className="mt-0.5 h-5 w-5 text-red-600" />
              <div>
                <h2 id="form-errors-title" className="text-sm font-semibold text-red-800">
                  {errorEntries.length === 1 ? 'Un champ est à corriger' : `${errorEntries.length} champs sont à corriger`}
                </h2>
                <ul className="mt-2 space-y-1 text-sm text-red-700">
                  {errorEntries.map(([field, message]) => (
                    <li key={field}>
                      <a
                        href={`#${field}`}
                        onClick={(event) => {
                          event.preventDefault();
                          focusField(field);
                        }}
                        className="rounded underline underline-offset-2 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                      >
                        {fieldLabels[field]}
                      </a>{' '}
                      : {message}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {submitError && (
          <div
            ref={submitErrorRef}
            tabIndex={-1}
            role="alert"
            className="mb-6 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <AlertIcon className="mt-0.5 h-5 w-5 text-red-600" />
            <p>{submitError}</p>
          </div>
        )}

        {/* Pendant l'enregistrement, la saisie est figée : ce qui part est ce qui est affiché. */}
        <fieldset disabled={isSaving} className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
          <legend className="sr-only">{legend}</legend>
          {children}

          <div className="flex flex-col-reverse gap-3 rounded-b-xl border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:px-6">
            <div className="space-y-1 sm:mr-auto">
              <p className="text-xs text-slate-500">
                <span className="text-red-600">*</span> Champ obligatoire
              </p>
              {draft && (
                // Annoncé seulement après la réponse du serveur : jamais « enregistré » à tort.
                <p className="min-h-4 text-xs" aria-live="polite">
                  {draft.error && !form.confirmLeave ? (
                    <span role="alert" className="text-red-700">{draft.error}</span>
                  ) : draft.savedAt && !methods.formState.isDirty ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckIcon className="h-3.5 w-3.5" />
                      Brouillon enregistré le {formatDateTime(draft.savedAt)}
                    </span>
                  ) : null}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleCancel}
              className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
            >
              <XIcon className="h-4 w-4" />
              Annuler
            </button>
            {draft && (
              <button
                type="button"
                onClick={draft.save}
                disabled={draft.isSaving}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
              >
                {draft.isSaving && !form.confirmLeave ? (
                  <span className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <BookmarkIcon className="h-4 w-4" />
                )}
                {draft.isSaving && !form.confirmLeave ? 'Enregistrement…' : 'Enregistrer le brouillon'}
              </button>
            )}
            <button
              type="submit"
              className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 disabled:cursor-not-allowed disabled:opacity-70 ${FOCUS_RING}`}
            >
              {isSaving ? (
                <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <CheckIcon className="h-4 w-4" />
              )}
              {isSaving ? savingLabel : submitLabel}
            </button>
          </div>
        </fieldset>
      </form>

      {draft ? (
        <LeaveDialog
          open={form.confirmLeave}
          subject={subject}
          resumed={Boolean(draft.id)}
          saving={draft.isSaving}
          error={draft.error}
          onContinue={form.closeConfirmLeave}
          onKeepForLater={draft.saveAndLeave}
          onAbandon={form.onLeave}
        />
      ) : (
        <ConfirmDialog
          open={form.confirmLeave}
          title="Abandonner la saisie ?"
          message={leaveMessage}
          confirmLabel="Abandonner"
          cancelLabel="Continuer la saisie"
          onConfirm={form.onLeave}
          onCancel={form.closeConfirmLeave}
        />
      )}
    </div>
  );
}
