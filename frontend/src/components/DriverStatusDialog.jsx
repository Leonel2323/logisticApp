import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import { AlertIcon, InfoIcon, LockIcon, TruckIcon } from './icons';
import { useDeactivateDriver, useReactivateDriver } from '../hooks/useDrivers';
import { useToast } from '../context/ToastContext';
import { deactivateBlockedReason, reactivateBlockedReason } from '../utils/driverAccess';
import {
  DRIVER_STATUS_REASON_LABELS,
  DRIVER_STATUS_REASON_OPTIONS,
  REASONS_REQUIRING_NOTE,
  RETURN_MAX_DAYS,
  STATUS_NOTE_MAX,
  STATUS_NOTE_MIN,
  driverFullName,
} from '../utils/driverTypes';
import { formatDate, formatDateTime, todayInDouala } from '../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;
const FIELD = `w-full rounded-lg border px-3 py-2 text-base text-slate-900 placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`;

const NOTE_PLACEHOLDERS = {
  conge: 'Ex. congé annuel, maladie…',
  suspension: 'Ex. suspension du permis pour trois mois…',
  mise_a_pied: 'Ex. mise à pied de huit jours…',
  indisponibilite: 'Ex. formation, raison familiale…',
  accident: 'Ex. accrochage au parc, en attente du constat…',
  autre: 'Décrivez le motif.',
};

const DAY_MS = 86_400_000;
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Ce que l'écran sait déjà d'un arrêt : motif, précision, retour prévu (vide pour un chauffeur en service). */
function initialValues(driver) {
  const stopped = driver?.status === 'inactif' && driver.status_reason && driver.status_reason in NOTE_PLACEHOLDERS;
  return {
    reason: stopped ? driver.status_reason : '',
    note: stopped ? driver.status_note ?? '' : '',
    until: stopped ? driver.status_until?.slice(0, 10) ?? '' : '',
    release: false,
  };
}

/** Erreurs de saisie (mêmes règles que le serveur, qui reste juge). */
function validate(values, { today, driver }) {
  const errors = {};
  const note = values.note.trim().replace(/\s+/g, ' ');
  if (!values.reason) errors.reason = 'Choisissez un motif.';
  if (REASONS_REQUIRING_NOTE.includes(values.reason) && note.length < STATUS_NOTE_MIN) {
    errors.note = `Précisez le motif « Autre » (${STATUS_NOTE_MIN} caractères au moins).`;
  }
  if (values.until) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.until)) errors.until = 'Saisissez une date complète.';
    else if (values.until < today) errors.until = `Le retour prévu ne peut pas être passé : à partir du ${formatDate(today)}.`;
    else if (values.until > addDays(today, RETURN_MAX_DAYS)) errors.until = 'Le retour prévu est trop lointain : deux ans au plus.';
  }
  if (driver.vehicle && !values.release) errors.release = 'Cochez cette case : un chauffeur hors service ne garde pas de véhicule.';
  return errors;
}

/**
 * Mettre un chauffeur hors service (motif obligatoire, précision, retour prévu) ou le remettre en service
 * (admin, supervisor). « Permis expiré » n'est jamais proposé : le serveur le constate seul et le lève au
 * renouvellement. Les refus prévisibles (mission en cours, permis échu) sont dits avant l'envoi ; le serveur
 * reste juge et son refus s'affiche dans la fenêtre.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {'deactivate'|'reactivate'} props.mode - « deactivate » sur un chauffeur déjà arrêté : modifier l'arrêt
 * @param {Object|null} props.driver - chauffeur de l'API (statut réel, motif, véhicule, permis)
 * @param {() => void} props.onClose
 * @param {() => void} [props.onRenewPermit] - ouvre la modification du permis (remise en service refusée)
 */
export default function DriverStatusDialog({ open, mode, driver, onClose, onRenewPermit }) {
  const ids = useId();
  const firstReasonRef = useRef(null);
  const checkedReasonRef = useRef(null);
  const closeRef = useRef(null);
  const confirmRef = useRef(null);
  const { showToast } = useToast();
  const deactivate = useDeactivateDriver();
  const reactivate = useReactivateDriver();
  const busy = deactivate.isPending || reactivate.isPending;

  const [values, setValues] = useState(() => initialValues(driver));
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);

  // Chaque ouverture repart de ce qui est enregistré.
  useEffect(() => {
    if (open) {
      setValues(initialValues(driver));
      setErrors({});
      setApiError(null);
    }
  }, [open, driver]);

  if (!driver) return null;

  const name = driverFullName(driver);
  const today = todayInDouala();
  const editing = mode === 'deactivate' && driver.status === 'inactif' && driver.status_reason !== 'permis_expire';
  const blocked = mode === 'deactivate' ? deactivateBlockedReason(driver) : reactivateBlockedReason(driver);
  const title = mode === 'reactivate' ? `Remettre ${name} en service` : editing ? `Modifier l'arrêt de ${name}` : `Mettre ${name} hors service`;
  const description =
    mode === 'reactivate'
      ? `${name} pourra de nouveau recevoir un véhicule et partir en sortie. L'opération est enregistrée au journal d'audit.`
      : `${name} ne sera plus proposé pour une affectation ni pour une sortie. Son historique reste consultable ; le motif est enregistré au journal d'audit.`;
  const initialFocus = blocked ? closeRef : mode === 'reactivate' ? confirmRef : values.reason ? checkedReasonRef : firstReasonRef;

  const set = (patch) => {
    setValues((current) => ({ ...current, ...patch }));
    setApiError(null);
    // Une erreur signalée disparaît dès que son champ change.
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !(key in patch))));
  };

  const failed = (err) => setApiError(err?.message || 'Opération impossible. Réessayez.');

  function submitDeactivate(event) {
    event.preventDefault();
    const found = validate(values, { today, driver });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const note = values.note.trim().replace(/\s+/g, ' ');
    const data = { reason: values.reason, ...(note ? { note } : {}), ...(values.until ? { until: values.until } : {}), release_vehicle: Boolean(driver.vehicle) };
    const label = DRIVER_STATUS_REASON_LABELS[values.reason];
    deactivate.mutate(
      { id: driver.id, data },
      {
        onSuccess: (updated) => {
          const released = updated?.previous_vehicle?.plate_number;
          showToast(
            editing
              ? `Arrêt de ${name} mis à jour (${label}).`
              : `${name} est hors service (${label})${released ? ` et retiré du véhicule ${released}` : ''}.`
          );
          onClose();
        },
        onError: failed,
      }
    );
  }

  function submitReactivate(event) {
    event.preventDefault();
    reactivate.mutate(
      { id: driver.id },
      {
        onSuccess: () => {
          showToast(`${name} est de nouveau en service.`);
          onClose();
        },
        onError: failed,
      }
    );
  }

  const errorBox = apiError && (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
      {apiError}
    </p>
  );

  return (
    <Modal open={open} title={title} description={description} onClose={onClose} busy={busy} initialFocusRef={initialFocus} size="lg">
      {blocked ? (
        <div className="space-y-4">
          {mode === 'reactivate' && <StopSummary driver={driver} />}
          <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/20">
            <LockIcon className="mt-0.5 h-4 w-4 text-amber-700" />
            <span>{blocked}</span>
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <button ref={closeRef} type="button" onClick={onClose} className={SECONDARY}>
              Fermer
            </button>
            {mode === 'reactivate' && onRenewPermit && (
              <button type="button" onClick={onRenewPermit} className={PRIMARY}>
                Renouveler le permis
              </button>
            )}
          </div>
        </div>
      ) : mode === 'reactivate' ? (
        <form onSubmit={submitReactivate} noValidate className="space-y-4">
          <StopSummary driver={driver} />
          {errorBox}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
              Annuler
            </button>
            <button ref={confirmRef} type="submit" disabled={busy} className={PRIMARY}>
              {reactivate.isPending ? 'Enregistrement…' : 'Remettre en service'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={submitDeactivate} noValidate className="space-y-5">
          <fieldset role="radiogroup" aria-describedby={errors.reason ? `${ids}-reason-error` : undefined}>
            <legend className="text-sm font-medium text-slate-700">
              Motif
              <span className="text-red-600" aria-hidden="true">
                {' '}
                *
              </span>
              <span className="sr-only"> (obligatoire)</span>
            </legend>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
              {DRIVER_STATUS_REASON_OPTIONS.map((option, index) => {
                const checked = values.reason === option.value;
                return (
                  <label
                    key={option.value}
                    className={`relative flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2.5 text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-focus-visible:ring-offset-1 ${
                      checked
                        ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                        : errors.reason
                          ? 'border-red-400 bg-white text-slate-700 hover:bg-slate-50'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      ref={index === 0 ? firstReasonRef : checked ? checkedReasonRef : undefined}
                      type="radio"
                      name={`${ids}-reason`}
                      value={option.value}
                      checked={checked}
                      onChange={() => set({ reason: option.value })}
                      aria-labelledby={`${ids}-${option.value}`}
                      aria-describedby={`${ids}-${option.value}-hint`}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    <span id={`${ids}-${option.value}`} className="font-medium">
                      {option.label}
                    </span>
                    <span id={`${ids}-${option.value}-hint`} className={`mt-0.5 text-xs ${checked ? 'text-slate-200' : 'text-slate-500'}`}>
                      {option.description}
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.reason && (
              <p id={`${ids}-reason-error`} className="mt-1.5 text-xs text-red-700">
                {errors.reason}
              </p>
            )}
          </fieldset>

          <NoteField id={`${ids}-note`} values={values} error={errors.note} onChange={(note) => set({ note })} />

          <div className="flex flex-col gap-1 sm:max-w-xs">
            <label htmlFor={`${ids}-until`} className="text-sm font-medium text-slate-700">
              Retour prévu <span className="text-xs font-normal text-slate-500">(facultatif)</span>
            </label>
            <input
              id={`${ids}-until`}
              type="date"
              value={values.until}
              min={today}
              max={addDays(today, RETURN_MAX_DAYS)}
              onChange={(event) => set({ until: event.target.value })}
              aria-invalid={errors.until ? true : undefined}
              aria-describedby={`${ids}-until-${errors.until ? 'error' : 'hint'}`}
              className={`${FIELD} ${errors.until ? 'border-red-400' : 'border-slate-300'}`}
            />
            {errors.until ? (
              <p id={`${ids}-until-error`} className="text-xs text-red-700">
                {errors.until}
              </p>
            ) : (
              <p id={`${ids}-until-hint`} className="text-xs text-slate-500">
                Un rappel : la remise en service reste une décision d’un responsable.
              </p>
            )}
          </div>

          {driver.vehicle && (
            <div>
              <label
                className={`flex cursor-pointer gap-3 rounded-lg border px-3 py-3 transition has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-focus-visible:ring-offset-1 ${
                  values.release ? 'border-slate-900 bg-slate-50' : errors.release ? 'border-red-400 bg-white' : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={values.release}
                  onChange={(event) => set({ release: event.target.checked })}
                  aria-labelledby={`${ids}-release-title`}
                  aria-describedby={`${ids}-release-${errors.release ? 'error' : 'hint'}`}
                  aria-invalid={errors.release ? true : undefined}
                  className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-slate-900"
                />
                <span className="min-w-0">
                  <span id={`${ids}-release-title`} className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                    <TruckIcon className="h-4 w-4 shrink-0 text-slate-600" />
                    Retirer {name} du véhicule {driver.vehicle.plate_number}
                  </span>
                  <span id={`${ids}-release-hint`} className="mt-0.5 block text-xs text-slate-600">
                    Le véhicule restera sans chauffeur, prêt pour une nouvelle affectation.
                  </span>
                </span>
              </label>
              {errors.release && (
                <p id={`${ids}-release-error`} className="mt-1.5 text-xs text-red-700">
                  {errors.release}
                </p>
              )}
            </div>
          )}

          {!editing && (
            <p className="flex gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900 ring-1 ring-inset ring-blue-600/20">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <span>Un permis expiré met le chauffeur hors service automatiquement : ce motif n’est pas à choisir.</span>
            </p>
          )}

          {errorBox}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
              Annuler
            </button>
            <button type="submit" disabled={busy} className={PRIMARY}>
              {deactivate.isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Mettre hors service'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function NoteField({ id, values, error, onChange }) {
  const required = REASONS_REQUIRING_NOTE.includes(values.reason);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        Précision
        {required ? (
          <>
            <span className="text-red-600" aria-hidden="true">
              {' '}
              *
            </span>
            <span className="sr-only"> (obligatoire)</span>
          </>
        ) : (
          <span className="ml-1.5 text-xs font-normal text-slate-500">(facultative)</span>
        )}
      </label>
      <textarea
        id={id}
        rows={2}
        value={values.note}
        maxLength={STATUS_NOTE_MAX}
        required={required}
        onChange={(event) => onChange(event.target.value)}
        placeholder={NOTE_PLACEHOLDERS[values.reason] ?? 'Ce que les autres responsables doivent savoir.'}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-${error ? 'error' : 'hint'}`}
        className={`${FIELD} resize-y ${error ? 'border-red-400' : 'border-slate-300'}`}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-red-700">
          {error}
        </p>
      ) : (
        <p id={`${id}-hint`} className="flex justify-between gap-3 text-xs text-slate-500">
          <span>Visible sur la fiche du chauffeur et gardée au journal.</span>
          <span className="tabular-nums" aria-hidden="true">
            {values.note.length}/{STATUS_NOTE_MAX}
          </span>
        </p>
      )}
    </div>
  );
}

/** Rappel de l'arrêt en cours : motif, précision, depuis quand et par qui, retour prévu. */
function StopSummary({ driver }) {
  const reason = DRIVER_STATUS_REASON_LABELS[driver.status_reason];
  if (!reason) return null;
  return (
    <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-xs font-medium text-slate-500">Motif</dt>
        <dd className="mt-0.5 font-medium text-slate-900">{reason}</dd>
      </div>
      {driver.status_changed_at && (
        <div>
          <dt className="text-xs font-medium text-slate-500">Hors service</dt>
          <dd className="mt-0.5 text-slate-700">
            depuis le <span className="tabular-nums">{formatDateTime(driver.status_changed_at)}</span>
            {driver.status_changed_by_name ? ` par ${driver.status_changed_by_name}` : ''}
          </dd>
        </div>
      )}
      {driver.status_note && (
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-slate-500">Précision</dt>
          <dd className="mt-0.5 break-words text-slate-700">{driver.status_note}</dd>
        </div>
      )}
      {driver.status_until && (
        <div>
          <dt className="text-xs font-medium text-slate-500">Retour prévu</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 tabular-nums text-slate-700">
            {driver.status_until < todayInDouala() && <AlertIcon className="h-4 w-4 text-amber-600" />}
            le {formatDate(driver.status_until)}
            {driver.status_until < todayInDouala() && <span className="text-amber-800">(dépassé)</span>}
          </dd>
        </div>
      )}
    </dl>
  );
}
