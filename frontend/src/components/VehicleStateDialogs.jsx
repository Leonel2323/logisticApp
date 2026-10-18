import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import Combobox from './Combobox';
import { InfoIcon } from './icons';
import { useAttachToTractor, useVehicleSearch } from '../hooks/useVehicles';
import { TRACTOR_SEMI_TYPE, vehicleLabel } from '../utils/vehicleTypes';

const NOTE_MAX = 500;
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;

/** Note facultative gardée au journal d'audit avec l'opération (même champ que l'affectation). */
function NoteField({ id, value, onChange, placeholder }) {
  const hintId = `${id}-aide`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        Note <span className="font-normal text-slate-500">(facultative)</span>
      </label>
      <textarea
        id={id}
        rows={2}
        value={value}
        maxLength={NOTE_MAX}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hintId}
        placeholder={placeholder}
        className={`rounded border border-slate-300 px-3 py-2 text-base placeholder:text-slate-500 sm:text-sm ${FOCUS_RING}`}
      />
      <p id={hintId} className="flex justify-between gap-3 text-xs text-slate-500">
        <span>Gardée au journal avec l’opération.</span>
        <span className="tabular-nums" aria-hidden="true">
          {value.length}/{NOTE_MAX}
        </span>
      </p>
    </div>
  );
}

function ErrorBox({ children }) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
      {children}
    </p>
  );
}

/**
 * Confirmation d'un changement d'état du véhicule (fin de mission, entrée ou fin de maintenance),
 * avec une note facultative. Le focus s'ouvre sur « Annuler » (un Entrée réflexe ne change rien) ;
 * pendant l'envoi, la fenêtre ne se ferme pas. Le refus du serveur s'affiche dans la fenêtre.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {import('react').ReactNode} [props.children] - Détail de l'objet (ex. la mission terminée).
 * @param {string} props.confirmLabel
 * @param {string} props.pendingLabel
 * @param {string} props.notePlaceholder
 * @param {boolean} props.pending
 * @param {string|null} props.error
 * @param {(note: string|undefined) => void} props.onConfirm
 * @param {() => void} props.onClose
 */
export function VehicleActionDialog({ open, title, description, children, confirmLabel, pendingLabel, notePlaceholder, pending, error, onConfirm, onClose }) {
  const noteId = useId();
  const cancelRef = useRef(null);
  const [note, setNote] = useState('');

  // Chaque ouverture repart d'une note vide.
  useEffect(() => {
    if (open) setNote('');
  }, [open]);

  return (
    <Modal open={open} title={title} description={description} onClose={onClose} busy={pending} initialFocusRef={cancelRef}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(note.trim() || undefined);
        }}
      >
        {children}
        <NoteField id={noteId} value={note} onChange={setNote} placeholder={notePlaceholder} />
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <button ref={cancelRef} type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={pending} className={PRIMARY}>
            {pending ? pendingLabel : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Rattache une ancienne remorque (type REMORQUE) au tracteur qui la tire : sa plaque devient la
 * semi-remorque du tracteur, puis elle est archivée (le serveur reste juge : 404, 409).
 * Seuls les tracteurs sans semi-remorque sont proposés (recherche côté serveur).
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, plate_number: string, driver?: { full_name: string }|null }} props.trailer
 * @param {() => void} props.onClose
 * @param {(result: { tractor: Object, trailer: Object }) => void} props.onAttached
 */
export function AttachTrailerDialog({ open, trailer, onClose, onAttached }) {
  const ids = useId();
  const comboId = `${ids}-tracteur`;
  const noteId = `${ids}-note`;
  const comboInputRef = useRef(null);
  const [tractorId, setTractorId] = useState('');
  // Plaque choisie, gardée : une nouvelle recherche peut ne plus contenir ce tracteur.
  const [chosenPlate, setChosenPlate] = useState(null);
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);

  const search = useVehicleSearch({ enabled: open, filters: { type: TRACTOR_SEMI_TYPE } });
  const attach = useAttachToTractor();

  useEffect(() => {
    if (open) {
      setTractorId('');
      setChosenPlate(null);
      setNote('');
      setFieldError(null);
      setError(null);
    }
  }, [open]);

  // Un tracteur qui a déjà sa semi-remorque ne peut pas en recevoir une autre (409).
  const free = search.vehicles.filter((vehicle) => !vehicle.trailer_plate_number);
  const equipped = search.vehicles.length - free.length;
  const options = free.map((vehicle) => ({
    value: String(vehicle.id),
    label: vehicle.plate_number,
    hint: [vehicleLabel(vehicle), vehicle.driver?.full_name].filter(Boolean).join(' · ') || 'Sans marque ni chauffeur',
  }));

  function submit(event) {
    event.preventDefault();
    setError(null);
    if (!tractorId) {
      setFieldError('Choisissez un tracteur dans la liste.');
      comboInputRef.current?.focus();
      return;
    }
    attach.mutate(
      { id: trailer.id, tractorId, reason: note.trim() || undefined },
      {
        onSuccess: (result) => onAttached(result),
        onError: (err) => {
          setError(err?.message || 'Rattachement impossible. Réessayez.');
          if (err?.status === 404 || err?.status === 409) search.refetch();
        },
      }
    );
  }

  return (
    <Modal
      open={open}
      title={`Rattacher la remorque ${trailer.plate_number}`}
      description="Choisissez le tracteur qui tire cette remorque : sa plaque devient l’immatriculation de la semi-remorque du tracteur."
      onClose={onClose}
      busy={attach.isPending}
      initialFocusRef={comboInputRef}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {search.isError ? (
          <div role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700 ring-1 ring-inset ring-red-200">
            <p>Impossible de charger les tracteurs.</p>
            <button
              type="button"
              onClick={() => search.refetch()}
              className={`mt-2 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-3 text-sm font-medium text-red-700 hover:bg-red-100 sm:min-h-9 ${FOCUS_RING}`}
            >
              Réessayer
            </button>
          </div>
        ) : (
          <Combobox
            id={comboId}
            inputRef={comboInputRef}
            label="Tracteur"
            required
            value={tractorId}
            selectedLabel={chosenPlate}
            options={options}
            onSearch={search.onSearch}
            loading={search.isLoading || search.searching}
            onChange={(next) => {
              setTractorId(next);
              setChosenPlate(free.find((vehicle) => String(vehicle.id) === next)?.plate_number ?? null);
              setFieldError(null);
            }}
            placeholder="Rechercher une plaque, une marque, un chauffeur…"
            emptyMessage="Aucun tracteur sans semi-remorque ne correspond."
            hint={equipped > 0 ? `${equipped} tracteur${equipped > 1 ? 's ont' : ' a'} déjà une semi-remorque et n’${equipped > 1 ? 'apparaissent' : 'apparaît'} pas.` : undefined}
            error={fieldError}
          />
        )}
        <p className="flex gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700 ring-1 ring-inset ring-slate-200">
          <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <span>
            La remorque est ensuite archivée : elle quitte la liste des véhicules, son historique est conservé
            {trailer.driver ? ` et ${trailer.driver.full_name} est libéré` : ''}.
          </span>
        </p>
        <NoteField id={noteId} value={note} onChange={setNote} placeholder="Ex. remorque attelée en permanence à ce tracteur" />
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <button type="button" onClick={onClose} disabled={attach.isPending} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={attach.isPending} className={PRIMARY}>
            {attach.isPending ? 'Rattachement…' : 'Rattacher au tracteur'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
