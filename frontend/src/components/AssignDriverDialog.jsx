import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import Combobox from './Combobox';
import { LockIcon, PhoneIcon, UserIcon } from './icons';
import { driverName, useDrivers } from '../hooks/useDrivers';
import { useAssignDriver, useUnassignDriver } from '../hooks/useVehicles';
import { useToast } from '../context/ToastContext';
import { driverChangeBlockedReason } from '../utils/vehicleAccess';
import { permitFitsVehicle, requiredPermitText } from '../utils/driverPermit';
import { formatPhone, phoneHref } from '../utils/phone';
import { initials } from '../utils/initials';

const NOTE_MAX = 500;
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;

/**
 * Affecter, remplacer ou retirer le chauffeur d'un véhicule (admin, supervisor).
 * Seuls les chauffeurs libres, en service et au permis adapté au type sont proposés (un chauffeur
 * conduit un seul véhicule actif) ;
 * en mission, le chauffeur présent ne peut pas changer : la fenêtre le dit avant l'essai.
 * Le serveur reste juge : son refus s'affiche dans la fenêtre, et la liste des chauffeurs
 * est relue (quelqu'un a pu affecter le même chauffeur entre-temps).
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, plate_number: string, status: string, driver_id: number|null,
 *   driver?: { full_name: string, phone?: string|null }|null }|null} props.vehicle
 * @param {() => void} props.onClose
 */
export default function AssignDriverDialog({ open, vehicle, onClose }) {
  const ids = useId();
  const comboId = `${ids}-chauffeur`;
  const noteId = `${ids}-note`;
  const noteHintId = `${ids}-note-aide`;
  const comboInputRef = useRef(null);
  const backButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const { showToast } = useToast();

  const [mode, setMode] = useState('assign');
  const [driverId, setDriverId] = useState('');
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);

  const drivers = useDrivers({ enabled: open });
  const assign = useAssignDriver();
  const unassign = useUnassignDriver();
  const busy = assign.isPending || unassign.isPending;

  // Chaque ouverture repart de zéro.
  useEffect(() => {
    if (open) {
      setMode('assign');
      setDriverId('');
      setNote('');
      setFieldError(null);
      setError(null);
    }
  }, [open, vehicle?.id]);

  // Le focus suit l'étape : « Retour » à la confirmation du retrait (un Entrée réflexe ne
  // retire personne), la recherche de chauffeur au retour au choix.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!open) return;
    if (mode === 'unassign') backButtonRef.current?.focus();
    else comboInputRef.current?.focus();
  }, [mode, open]);

  if (!vehicle) return null;

  const plate = vehicle.plate_number;
  const current = vehicle.driver_id ? vehicle.driver : null;
  const currentName = current?.full_name ?? (vehicle.driver_id ? `Chauffeur #${vehicle.driver_id}` : null);
  const blocked = driverChangeBlockedReason(vehicle);

  const all = drivers.data ?? [];
  // Libres : en service et sans véhicule actif. Le chauffeur actuel est exclu (déjà sur ce véhicule) ;
  // un chauffeur hors service ne reçoit plus de véhicule, ni un permis qui ne permet pas ce type
  // (le serveur refuse les deux : 409).
  const available = all.filter((driver) => !driver.vehicle_id && driver.status !== 'inactif');
  const free = available.filter((driver) => permitFitsVehicle(driver.permit_category, vehicle.type));
  const unfit = available.length - free.length;
  const requirement = requiredPermitText(vehicle.type);
  const inactive = all.filter((driver) => driver.status === 'inactif' && !driver.vehicle_id).length;
  const busyElsewhere = all.filter((driver) => driver.vehicle_id && driver.vehicle_id !== vehicle.id).length;
  const plural = (count, one, many) => (count > 1 ? many : one);
  const leftOut = [
    busyElsewhere > 0 &&
      `${busyElsewhere} ${plural(busyElsewhere, "chauffeur déjà affecté à un autre véhicule n'est pas proposé", 'chauffeurs déjà affectés à un autre véhicule ne sont pas proposés')}.`,
    unfit > 0 &&
      `${unfit} ${plural(unfit, 'chauffeur libre', 'chauffeurs libres')} sans le permis exigé (${requirement}) ${plural(unfit, "n'est pas proposé", 'ne sont pas proposés')}.`,
  ]
    .filter(Boolean)
    .join(' ');
  const emptyHint =
    unfit > 0
      ? `Aucun chauffeur libre ne peut conduire ce véhicule : la ${requirement} est exigée. Complétez ou mettez à jour le permis sur la fiche du chauffeur.`
      : inactive > 0
        ? 'Aucun chauffeur libre : les autres conduisent déjà un véhicule ou sont inactifs.'
        : 'Tous les chauffeurs conduisent déjà un véhicule : retirez-en un de son véhicule pour le libérer.';
  const options = free.map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: driver.phone ? formatPhone(driver.phone) : 'Sans téléphone',
  }));
  const selected = free.find((driver) => String(driver.id) === driverId);

  function failed(err) {
    setError(err?.message || 'Opération impossible. Réessayez.');
    // Refus lié aux données (chauffeur pris, supprimé…) : la liste proposée est relue.
    if (err?.status === 404 || err?.status === 409) drivers.refetch();
  }

  function handleAssign(event) {
    event.preventDefault();
    setError(null);
    if (!selected) {
      setFieldError('Choisissez un chauffeur dans la liste.');
      comboInputRef.current?.focus();
      return;
    }
    const name = driverName(selected);
    assign.mutate(
      { id: vehicle.id, driverId, reason: note.trim() || undefined },
      {
        onSuccess: () => {
          showToast(`${name} affecté au véhicule ${plate}.`);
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
      { id: vehicle.id, reason: note.trim() || undefined },
      {
        onSuccess: () => {
          showToast(`${currentName} retiré du véhicule ${plate}.`);
          onClose();
        },
        onError: failed,
      }
    );
  }

  const description = blocked
    ? undefined
    : mode === 'unassign'
      ? `Le véhicule ${plate} n'aura plus de chauffeur. Le retrait est enregistré au journal d'audit.`
      : `Choisissez qui conduira le véhicule ${plate}. Chaque affectation est enregistrée au journal d'audit.`;

  const noteField = (
    <div className="flex flex-col gap-1">
      <label htmlFor={noteId} className="text-sm font-medium text-slate-700">
        Note <span className="font-normal text-slate-500">(facultative)</span>
      </label>
      <textarea
        id={noteId}
        rows={2}
        value={note}
        maxLength={NOTE_MAX}
        onChange={(event) => setNote(event.target.value)}
        aria-describedby={noteHintId}
        placeholder="Ex. relève de nuit, congé, panne…"
        className={`rounded border border-slate-300 px-3 py-2 text-base placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`}
      />
      <p id={noteHintId} className="flex justify-between gap-3 text-xs text-slate-500">
        <span>Gardée au journal avec l’opération.</span>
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

  return (
    <Modal
      open={open}
      title={`Chauffeur du véhicule ${plate}`}
      description={description}
      onClose={onClose}
      busy={busy}
      initialFocusRef={blocked ? closeButtonRef : comboInputRef}
    >
      <div className="space-y-4">
        <CurrentDriver
          name={currentName}
          phone={current?.phone}
          action={
            current && !blocked && mode === 'assign' ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('unassign');
                }}
                className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-red-700 transition hover:bg-red-50 sm:min-h-9 ${FOCUS_RING}`}
              >
                Retirer
              </button>
            ) : null
          }
        />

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
        ) : mode === 'unassign' ? (
          <form onSubmit={handleUnassign} noValidate className="space-y-4">
            {noteField}
            {errorBox}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <button
                ref={backButtonRef}
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('assign');
                }}
                disabled={busy}
                className={SECONDARY}
              >
                Retour
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`${BUTTON} bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-400`}
              >
                {unassign.isPending ? 'Retrait…' : 'Retirer le chauffeur'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAssign} noValidate className="space-y-4">
            {drivers.isError ? (
              <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-inset ring-red-200">
                <p>Impossible de charger les chauffeurs.</p>
                <button
                  type="button"
                  onClick={() => drivers.refetch()}
                  className={`mt-2 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-3 text-sm font-medium text-red-700 hover:bg-red-100 sm:min-h-9 ${FOCUS_RING}`}
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <Combobox
                id={comboId}
                inputRef={comboInputRef}
                label={current ? 'Nouveau chauffeur' : 'Chauffeur'}
                required
                value={driverId}
                selectedLabel={selected ? driverName(selected) : null}
                options={options}
                loading={drivers.isLoading}
                placeholder="Rechercher un chauffeur…"
                emptyMessage={free.length === 0 ? 'Aucun chauffeur libre.' : 'Aucun chauffeur ne correspond.'}
                onChange={(value) => {
                  setDriverId(value);
                  setFieldError(null);
                }}
                error={fieldError}
                hint={drivers.isLoading ? undefined : free.length === 0 ? emptyHint : leftOut || undefined}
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
                disabled={busy || drivers.isError}
                className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`}
              >
                {assign.isPending ? 'Enregistrement…' : current ? 'Remplacer le chauffeur' : 'Affecter'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

function CurrentDriver({ name, phone, action }) {
  if (!name) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <UserIcon className="h-5 w-5" />
        </span>
        Aucun chauffeur affecté pour l’instant.
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white"
        aria-hidden="true"
      >
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Chauffeur actuel</p>
        <p className="break-words font-medium text-slate-900">{name}</p>
        {phone && (
          <a
            href={phoneHref(phone)}
            className={`inline-flex min-h-6 items-center gap-1 rounded text-sm tabular-nums text-slate-600 hover:text-slate-900 hover:underline ${FOCUS_RING}`}
          >
            <PhoneIcon className="h-3.5 w-3.5" />
            {formatPhone(phone)}
          </a>
        )}
      </div>
      {action}
    </div>
  );
}
