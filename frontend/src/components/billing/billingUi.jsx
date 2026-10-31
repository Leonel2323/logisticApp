import { forwardRef, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import StatusBadge from '../StatusBadge';
import { FILE_STATUS_COLORS, INVOICE_STATUS_COLORS, NATURE_COLORS, PAYMENT_STATUS_COLORS } from '../../utils/billing';

// Éléments communs aux écrans de facturation (catalogue, tiers, paramètres) : mêmes classes que le
// reste de l'application (palette slate, cibles de 44 px, anneaux de focus visibles).

export const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
export const PRIMARY_BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
export const SECONDARY_BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
export const INPUT = 'min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 shadow-sm transition-colors focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm';
const inputTone = (error) => (error ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400');

export function CodeChip({ children }) {
  return (
    <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
      {children}
    </span>
  );
}

export function NatureBadge({ nature }) {
  const { t } = useTranslation('billing');
  return <StatusBadge status={nature} colorMap={NATURE_COLORS} labelMap={{ [nature]: t(`natures.${nature}`) }} />;
}

export function FileStatusBadge({ status }) {
  const { t } = useTranslation('billing');
  return <StatusBadge status={status} colorMap={FILE_STATUS_COLORS} labelMap={{ [status]: t(`fileStatuses.${status}`) }} />;
}

export function InvoiceStatusBadge({ status }) {
  const { t } = useTranslation('billing');
  return <StatusBadge status={status} colorMap={INVOICE_STATUS_COLORS} labelMap={{ [status]: t(`invoiceStatuses.${status}`) }} />;
}

export function PaymentBadge({ status }) {
  const { t } = useTranslation('billing');
  return <StatusBadge status={status} colorMap={PAYMENT_STATUS_COLORS} labelMap={{ [status]: t(`paymentStatuses.${status}`) }} />;
}

/** Spécimen (série SPC, sans valeur) : toujours dit en toutes lettres, jamais par la couleur seule. */
export function SpecimenBadge() {
  const { t } = useTranslation('billing');
  return (
    <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-900 ring-1 ring-inset ring-amber-600/30">
      {t('specimen')}
    </span>
  );
}

const ACTIVE_COLORS = {
  active: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  inactive: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

export function ActiveBadge({ active }) {
  const { t } = useTranslation('billing');
  const status = active ? 'active' : 'inactive';
  return <StatusBadge status={status} colorMap={ACTIVE_COLORS} labelMap={{ [status]: t(`status.${status}`) }} />;
}

/** Champ libellé + saisie + aide ou erreur, relié pour les lecteurs d'écran. */
export function Field({ id, label, required = false, hint, error, children }) {
  const describedBy = error ? `${id}-erreur` : hint ? `${id}-aide` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span className="text-red-600" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {children({ 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy, 'aria-required': required || undefined })}
      {error ? (
        <p id={`${id}-erreur`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-aide`} className="text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

// forwardRef : react-hook-form (register) lit la saisie par la référence du champ (React 18).
export const TextInput = forwardRef(function TextInput({ id, error, className = '', ...props }, ref) {
  return <input ref={ref} id={id} className={`${INPUT} ${inputTone(error)} ${className}`} {...props} />;
});

export const SelectInput = forwardRef(function SelectInput({ id, error, className = '', children, ...props }, ref) {
  return (
    <select ref={ref} id={id} className={`${INPUT} cursor-pointer ${inputTone(error)} ${className}`} {...props}>
      {children}
    </select>
  );
});

export function FormError({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
      {message}
    </p>
  );
}

/**
 * Formulaire d'une fenêtre de saisie, même règle que useEntityForm : « requis » n'apparaît qu'à l'envoi,
 * quitter un champ réellement modifié applique aussitôt ses règles, puis la correction se valide en direct.
 * Après un envoi refusé, le focus est donné par ErrorSummary (récapitulatif ou champ fautif).
 */
export function useDialogForm(defaultValues) {
  const form = useForm({ defaultValues, mode: 'onSubmit', reValidateMode: 'onChange', shouldFocusError: false });
  const { register: baseRegister, getFieldState, trigger } = form;
  const register = useCallback(
    (name, options = {}) =>
      baseRegister(name, {
        ...options,
        onBlur: (event) => {
          options.onBlur?.(event);
          if (getFieldState(name).isDirty) trigger(name);
        },
      }),
    [baseRegister, getFieldState, trigger]
  );
  return { ...form, register };
}

/**
 * Fermeture d'une fenêtre de saisie : si quelque chose a été saisi (Échap, clic à côté ou « Annuler »),
 * l'abandon est d'abord confirmé ; sinon la fenêtre se ferme aussitôt.
 */
export function useGuardedClose(isDirty, onClose) {
  const [leaving, setLeaving] = useState(false);
  const requestClose = useCallback(() => (isDirty ? setLeaving(true) : onClose()), [isDirty, onClose]);
  const keepEditing = useCallback(() => setLeaving(false), []);
  const discard = useCallback(() => {
    setLeaving(false);
    onClose();
  }, [onClose]);
  return { leaving, requestClose, keepEditing, discard };
}

/**
 * Récapitulatif des erreurs (2 au moins) après un envoi refusé : mis au point, chaque erreur mène à son champ.
 * Les erreurs restent aussi affichées sous chaque champ.
 */
export function ErrorSummary({ errors, labels, onSelect, submitCount }) {
  const { t } = useTranslation('billing');
  const titleId = useId();
  const ref = useRef(null);
  const entries = Object.entries(labels).filter(([field]) => errors[field]?.message);
  const many = entries.length >= 2;
  // Chaque envoi refusé (useForm avec shouldFocusError: false) : le focus va au récapitulatif s'il y a
  // plusieurs erreurs, sinon au champ fautif ; une seule fois par envoi : corriger un champ ne le déplace pas.
  const focusedFor = useRef(0);
  const firstField = entries[0]?.[0];
  useEffect(() => {
    if (submitCount <= focusedFor.current || !firstField) return;
    focusedFor.current = submitCount;
    if (many) ref.current?.focus();
    else onSelect(firstField);
  }, [submitCount, many, firstField, onSelect]);
  if (!many) return null;
  return (
    <div ref={ref} role="alert" tabIndex={-1} aria-labelledby={titleId} className={`rounded-lg bg-red-50 px-4 py-3 ring-1 ring-red-200 ${FOCUS_RING}`}>
      <p id={titleId} className="text-sm font-semibold text-red-800">
        {t('common.errorSummary', { count: entries.length })}
      </p>
      <ul className="mt-1.5 space-y-0.5">
        {entries.map(([field, label]) => (
          <li key={field}>
            <button
              type="button"
              onClick={() => onSelect(field)}
              className={`min-h-6 cursor-pointer rounded text-left text-sm text-red-800 underline underline-offset-2 hover:text-red-900 ${FOCUS_RING}`}
            >
              {t('common.errorItem', { label, message: errors[field].message })}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeaveConfirm({ onKeep, onDiscard }) {
  const { t } = useTranslation('billing');
  const keepRef = useRef(null);
  const titleId = useId();
  useEffect(() => keepRef.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={titleId} className="rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
      <p id={titleId} className="text-sm font-semibold text-amber-900">
        {t('common.leaveTitle')}
      </p>
      <p className="mt-0.5 text-sm text-amber-900">{t('common.leaveText')}</p>
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button
          type="button"
          onClick={onDiscard}
          className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 transition hover:bg-red-50 ${FOCUS_RING}`}
        >
          {t('actions.discard')}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className={PRIMARY_BUTTON}>
          {t('actions.keepEditing')}
        </button>
      </div>
    </div>
  );
}

export function DialogActions({ onCancel, busy, submitLabel, guard }) {
  const { t } = useTranslation('billing');
  if (guard?.leaving) return <LeaveConfirm onKeep={guard.keepEditing} onDiscard={guard.discard} />;
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end sm:gap-3">
      <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY_BUTTON}>
        {t('actions.cancel')}
      </button>
      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? t('actions.saving') : (submitLabel ?? t('actions.save'))}
      </button>
    </div>
  );
}

export function ListError({ message, onRetry }) {
  const { t } = useTranslation('billing');
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
      <p className="text-sm text-red-700">{message || t('common.loadError')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
      >
        {t('actions.retry')}
      </button>
    </div>
  );
}

/** Squelette d'une liste : tableau sur grand écran, cartes ailleurs, à la forme du contenu. */
export function ListSkeleton({ label, columns = 5 }) {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:block" aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3.5 last:border-0">
            {Array.from({ length: columns }, (_, col) => (
              <div key={col} className={`h-4 motion-safe:animate-pulse rounded bg-slate-200 ${col === 1 ? 'flex-1' : 'w-20'}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden" aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="h-4 w-3/4 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="mt-2 h-4 w-1/2 motion-safe:animate-pulse rounded bg-slate-100" />
            <div className="mt-4 h-11 motion-safe:animate-pulse rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Bandeau fin de chargement d'une nouvelle page : l'ancienne reste lisible, atténuée. */
export function FetchingBar({ show }) {
  if (!show) return null;
  return (
    <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
      <div className="h-full w-1/3 motion-safe:animate-pulse rounded-full bg-slate-600" />
    </div>
  );
}
