import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import Combobox from './Combobox';
import { LockIcon, TruckIcon } from './icons';
import { useAssignVehicle, useUnassignVehicle } from '../hooks/useDrivers';
import { useFreeVehicles } from '../hooks/useVehicles';
import { useToast } from '../context/ToastContext';
import { assignBlockedReason, unassignBlockedReason } from '../utils/driverAccess';
import { driverFullName } from '../utils/driverTypes';
import { LEGACY_TRAILER_TYPE, VEHICLE_STATUS_LABELS, VEHICLE_TYPE_LABELS, vehicleLabel } from '../utils/vehicleTypes';
import { permitFitsVehicle, requiredPermitText } from '../utils/driverPermit';

// Types de véhicule au pluriel, pour dire lesquels le permis ne permet pas.
const PLURAL_TYPES = { TRACTEUR_SEMI: 'les tracteurs + semi-remorques', PORTEUR: 'les camions porteurs' };

const NOTE_MAX = 500;
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

/**
 * Affecter ou retirer le véhicule d'un chauffeur (admin, supervisor). Un chauffeur conduit un
 * seul véhicule actif : sans véhicule, la fenêtre propose les véhicules libres (recherche
 * côté serveur) ; avec un véhicule, elle propose de le retirer (pour en changer, on le retire
 * d'abord). Un chauffeur inactif, ou un véhicule en mission, est expliqué avant l'essai. Le
 * serveur reste juge : son refus s'affiche dans la fenêtre et la liste proposée est relue
 * (quelqu'un a pu prendre le même véhicule entre-temps).
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, first_name?: string, last_name?: string, full_name?: string, status: string,
 *   vehicle?: { id: number, plate_number: string, type?: string, status?: string }|null }|null} props.driver
 * @param {() => void} props.onClose
 */
export default function AssignVehicleDialog({ open, driver, onClose }) {
  const ids = useId();
  const comboId = `${ids}-vehicule`;
  const noteId = `${ids}-note`;
  const noteHintId = `${ids}-note-aide`;
  const comboInputRef = useRef(null);
  const noteRef = useRef(null);
  const closeButtonRef = useRef(null);
  const { showToast } = useToast();

  const [vehicleId, setVehicleId] = useState('');
  const [chosen, setChosen] = useState(null);
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);

  const current = driver?.vehicle ?? null;
  // Sans catégorie de permis, aucun véhicule n'est conduisible (le serveur refuserait : 409).
  const noCategory = driver && !current && !driver.permit_category
    ? "La catégorie du permis de ce chauffeur n'est pas renseignée : complétez sa fiche avant de lui affecter un véhicule."
    : null;
  const blocked = driver ? (current ? unassignBlockedReason(driver) : assignBlockedReason(driver) ?? noCategory) : null;
  // Les véhicules libres ne se chargent que pour choisir : ni pour un retrait, ni quand c'est refusé d'avance.
  const choosing = open && Boolean(driver) && !current && !blocked;
  const free = useFreeVehicles({ enabled: choosing });
  const assign = useAssignVehicle();
  const unassign = useUnassignVehicle();
  const busy = assign.isPending || unassign.isPending;

  // Chaque ouverture repart de zéro.
  useEffect(() => {
    if (open) {
      setVehicleId('');
      setChosen(null);
      setNote('');
      setFieldError(null);
      setError(null);
    }
  }, [open, driver?.id]);

  if (!driver) return null;

  const name = driverFullName(driver);
  // Une remorque seule (ancien type) ne reçoit pas de chauffeur, et le permis doit permettre le type du
  // véhicule : le serveur refuserait les autres (409).
  const candidates = free.vehicles.filter((vehicle) => vehicle.type !== LEGACY_TRAILER_TYPE);
  const drivable = candidates.filter((vehicle) => permitFitsVehicle(driver.permit_category, vehicle.type));
  const excludedTypes = [...new Set(candidates.filter((vehicle) => !drivable.includes(vehicle)).map((vehicle) => vehicle.type))];
  const options = drivable.map((vehicle) => ({
    value: String(vehicle.id),
    label: vehicle.plate_number,
    hint: [VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type, vehicleLabel(vehicle), VEHICLE_STATUS_LABELS[vehicle.status]].filter(Boolean).join(' · '),
  }));

  function failed(err) {
    setError(err?.message || 'Opération impossible. Réessayez.');
    // Refus lié aux données (véhicule pris, supprimé…) : la liste proposée est relue.
    if (err?.status === 404 || err?.status === 409) free.refetch();
  }

  function handlePick(value) {
    setVehicleId(value);
    setFieldError(null);
    const vehicle = drivable.find((item) => String(item.id) === value);
    // Gardé à part : une nouvelle recherche peut retirer ce véhicule de la liste affichée.
    setChosen(vehicle ? { id: vehicle.id, plate: vehicle.plate_number } : null);
  }

  function handleAssign(event) {
    event.preventDefault();
    setError(null);
    if (!chosen || String(chosen.id) !== vehicleId) {
      setFieldError('Choisissez un véhicule dans la liste.');
      comboInputRef.current?.focus();
      return;
    }
    assign.mutate(
      { id: driver.id, vehicleId: chosen.id, reason: note.trim() || undefined },
      {
        onSuccess: () => {
          showToast(`${name} affecté au véhicule ${chosen.plate}.`);
          onClose();
        },
        onError: failed,
      }
    );
  }

  function handleUnassign(event) {
    event.preventDefault();
    setError(null);
    unassign.mutate(
      { id: driver.id, reason: note.trim() || undefined },
      {
        onSuccess: () => {
          showToast(`${name} retiré du véhicule ${current.plate_number}.`);
          onClose();
        },
        onError: failed,
      }
    );
  }

  const description = blocked
    ? undefined
    : current
      ? `${name} conduit actuellement le véhicule ${current.plate_number}. Pour lui en affecter un autre, retirez d'abord celui-ci : le retrait est enregistré au journal d'audit.`
      : `Choisissez le véhicule que conduira ${name}. Chaque affectation est enregistrée au journal d'audit.`;

  const noteField = (
    <div className="flex flex-col gap-1">
      <label htmlFor={noteId} className="text-sm font-medium text-slate-700">
        Note <span className="font-normal text-slate-500">(facultative)</span>
      </label>
      <textarea
        id={noteId}
        ref={noteRef}
        rows={2}
        value={note}
        maxLength={NOTE_MAX}
        onChange={(event) => setNote(event.target.value)}
        aria-describedby={noteHintId}
        placeholder="Ex. relève de nuit, congé, panne…"
        className={`rounded border border-slate-300 px-3 py-2 text-base placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`}
      />
      <p id={noteHintId} className="flex justify-between gap-3 text-xs text-slate-500">
        <span>Gardée au journal avec l&apos;opération.</span>
        <span className="tabular-nums" aria-hidden="true">
          {note.length}/{NOTE_MAX}
        </span>
      </p>
    </div>
  );

  const errorBox = error && (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
      {error}
    </p>
  );

  let comboHint;
  if (!free.isLoading && !free.searching) {
    if (free.total === 0) comboHint = 'Tous les véhicules ont déjà un chauffeur : retirez-en un depuis la fiche du véhicule pour le libérer.';
    else if (excludedTypes.length > 0) {
      const types = excludedTypes.map((type) => `${PLURAL_TYPES[type] ?? type} (${requiredPermitText(type)})`).join(' et ');
      comboHint = `Permis de catégorie ${driver.permit_category} : ${types} ne sont pas proposés.`;
    } else if (free.total > free.vehicles.length) {
      comboHint = `Les ${free.vehicles.length} premiers véhicules libres sont listés (${free.total} au total) : précisez la plaque pour affiner.`;
    }
  }

  return (
    <Modal
      open={open}
      title={`Véhicule de ${name}`}
      description={description}
      onClose={onClose}
      busy={busy}
      initialFocusRef={blocked ? closeButtonRef : current ? noteRef : comboInputRef}
    >
      <div className="space-y-4">
        <CurrentVehicle vehicle={current} />

        {blocked ? (
          <>
            <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/20">
              <LockIcon className="mt-0.5 h-4 w-4 text-amber-700" />
              <span>{blocked}</span>
            </p>
            <div className="flex justify-end">
              <button ref={closeButtonRef} type="button" onClick={onClose} className={`${SECONDARY} w-full sm:w-auto`}>
                Fermer
              </button>
            </div>
          </>
        ) : current ? (
          <form onSubmit={handleUnassign} noValidate className="space-y-4">
            {noteField}
            {errorBox}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
                Annuler
              </button>
              <button type="submit" disabled={busy} className={`${BUTTON} bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-400`}>
                {unassign.isPending ? 'Retrait…' : 'Retirer le véhicule'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAssign} noValidate className="space-y-4">
            {free.isError ? (
              <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-inset ring-red-200">
                <p>Impossible de charger les véhicules.</p>
                <button
                  type="button"
                  onClick={() => free.refetch()}
                  className={`mt-2 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-3 text-sm font-medium text-red-700 hover:bg-red-100 sm:min-h-9 ${FOCUS_RING}`}
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <Combobox
                id={comboId}
                inputRef={comboInputRef}
                label="Véhicule"
                required
                value={vehicleId}
                selectedLabel={chosen?.plate ?? null}
                options={options}
                onSearch={free.onSearch}
                loading={free.isLoading || free.searching}
                placeholder="Rechercher une plaque, une marque…"
                emptyMessage="Aucun véhicule libre ne correspond."
                onChange={handlePick}
                error={fieldError}
                hint={comboHint}
              />
            )}
            {noteField}
            {errorBox}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy || free.isError}
                className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`}
              >
                {assign.isPending ? 'Enregistrement…' : 'Affecter'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

function CurrentVehicle({ vehicle }) {
  if (!vehicle) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <TruckIcon className="h-5 w-5" />
        </span>
        Aucun véhicule affecté pour l&apos;instant.
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white" aria-hidden="true">
        <TruckIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Véhicule actuel</p>
        <p className="break-all font-mono font-semibold tracking-wide text-slate-900">{vehicle.plate_number}</p>
        {(vehicle.type || vehicle.status) && (
          <p className="text-sm text-slate-600">
            {[VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type, VEHICLE_STATUS_LABELS[vehicle.status]].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}
