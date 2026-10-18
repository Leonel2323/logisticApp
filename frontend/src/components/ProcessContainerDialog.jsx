import { useEffect, useId, useRef, useState } from 'react';
import Modal from './Modal';
import Combobox from './Combobox';
import { InfoIcon } from './icons';
import { useMarkContainerProcessed } from '../hooks/useContainers';
import { useVehicleSearch } from '../hooks/useVehicles';
import { driverName, useDrivers } from '../hooks/useDrivers';
import { PORTEUR_CONTAINER_TYPES, PORTEUR_TYPE, VEHICLE_TYPE_LABELS, missionRefusal } from '../utils/vehicleTypes';
import { formatPhone } from '../utils/phone';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;

/** Ligne d'aide d'un véhicule proposé : type, semi-remorque, chauffeur. */
function vehicleHint(vehicle) {
  return [
    VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type,
    vehicle.trailer_plate_number ? `semi-remorque ${vehicle.trailer_plate_number}` : null,
    vehicle.driver?.full_name ?? 'sans chauffeur',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * « Marquer traité » : le véhicule qui part avec le conteneur et son chauffeur, tous deux
 * facultatifs. Avec un véhicule, sa mission commence (il passe « En mission »). Ne sont proposés
 * que les véhicules disponibles qui peuvent porter ce conteneur (pas de remorque seule, camion
 * porteur pour 20 pieds au plus) ; le chauffeur du véhicule est proposé par défaut. Le serveur
 * reste juge : son refus s'affiche dans la fenêtre, et la liste des véhicules est relue.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, container_number: string, type: string }|null} props.container
 * @param {string|number} [props.bookingId] - Fiche d'un booking : ses stats bougent tout de suite.
 * @param {() => void} props.onClose
 */
export default function ProcessContainerDialog({ open, container, bookingId, onClose }) {
  const ids = useId();
  const vehicleComboId = `${ids}-vehicule`;
  const driverComboId = `${ids}-chauffeur`;
  const vehicleInputRef = useRef(null);
  const [vehicle, setVehicle] = useState(null);
  const [driverId, setDriverId] = useState('');
  // Chauffeur choisi à la main : un autre véhicule ne le remplace plus.
  const [driverTouched, setDriverTouched] = useState(false);
  const [error, setError] = useState(null);

  const search = useVehicleSearch({ enabled: open, filters: { status: 'disponible' } });
  const drivers = useDrivers({ enabled: open });
  const markProcessed = useMarkContainerProcessed();
  const pending = markProcessed.isPending;

  // Chaque ouverture repart de zéro.
  useEffect(() => {
    if (open) {
      setVehicle(null);
      setDriverId('');
      setDriverTouched(false);
      setError(null);
    }
  }, [open, container?.id]);

  if (!container) return null;

  const containerType = container.type;
  // Disponibles et aptes à ce conteneur ; le serveur refuserait les autres (409).
  const eligible = search.vehicles.filter((candidate) => !missionRefusal(candidate, containerType));
  const porteursExcluded = !PORTEUR_CONTAINER_TYPES.includes(containerType) && search.vehicles.some((candidate) => candidate.type === PORTEUR_TYPE);
  const vehicleOptions = eligible.map((candidate) => ({ value: String(candidate.id), label: candidate.plate_number, hint: vehicleHint(candidate) }));

  // Chauffeurs en service ; un chauffeur inactif ne conduit pas.
  const activeDrivers = (drivers.data ?? []).filter((driver) => driver.status !== 'inactif');
  const driverOptions = activeDrivers.map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: [driver.vehicle_plate ? `Conduit ${driver.vehicle_plate}` : 'Sans véhicule', driver.phone ? formatPhone(driver.phone) : null]
      .filter(Boolean)
      .join(' · '),
  }));
  const chosenDriver = activeDrivers.find((driver) => String(driver.id) === driverId);

  function pickVehicle(next) {
    const picked = eligible.find((candidate) => String(candidate.id) === next) ?? null;
    setVehicle(picked);
    setError(null);
    // Par défaut, le chauffeur affecté au véhicule conduit la mission.
    if (!driverTouched) setDriverId(picked?.driver_id ? String(picked.driver_id) : '');
  }

  function submit(event) {
    event.preventDefault();
    setError(null);
    const data = {
      ...(vehicle && { vehicle_id: vehicle.id }),
      ...(driverId && { driver_id: Number(driverId) }),
    };
    markProcessed.mutate(
      { id: container.id, data, bookingId, type: containerType, inlineError: true },
      {
        onSuccess: () => onClose(),
        onError: (err) => {
          setError(err?.message || 'Impossible de marquer le conteneur comme traité.');
          if (err?.status === 404 || err?.status === 409) search.refetch();
        },
      }
    );
  }

  const vehicleHintText = search.isError
    ? 'Véhicules indisponibles pour le moment : vous pouvez traiter le conteneur sans véhicule.'
    : porteursExcluded
      ? `Seuls les véhicules disponibles sont proposés ; pas de camion porteur pour un ${containerType} (20 pieds au plus).`
      : 'Seuls les véhicules disponibles sont proposés.';

  return (
    <Modal
      open={open}
      title={`Marquer traité ${container.container_number}`}
      description="Le traitement est daté de maintenant et enregistré à votre nom."
      onClose={onClose}
      busy={pending}
      initialFocusRef={vehicleInputRef}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Combobox
          id={vehicleComboId}
          inputRef={vehicleInputRef}
          label="Véhicule (facultatif)"
          value={vehicle ? String(vehicle.id) : ''}
          selectedLabel={vehicle?.plate_number ?? null}
          options={vehicleOptions}
          onSearch={search.onSearch}
          loading={search.isLoading || search.searching}
          onChange={pickVehicle}
          placeholder="Rechercher une plaque, un chauffeur…"
          emptyMessage="Aucun véhicule disponible ne correspond."
          hint={vehicleHintText}
          disabled={search.isError}
        />
        <Combobox
          id={driverComboId}
          label="Chauffeur (facultatif)"
          value={driverId}
          selectedLabel={chosenDriver ? driverName(chosenDriver) : null}
          options={driverOptions}
          loading={drivers.isLoading}
          onChange={(next) => {
            setDriverId(next);
            setDriverTouched(true);
            setError(null);
          }}
          placeholder="Rechercher un chauffeur…"
          emptyMessage="Aucun chauffeur ne correspond."
          hint={
            drivers.isError
              ? 'Chauffeurs indisponibles pour le moment.'
              : vehicle?.driver && !driverTouched
                ? `Chauffeur du véhicule ${vehicle.plate_number}, proposé par défaut.`
                : 'Sans choix, le chauffeur affecté au véhicule conduit la mission.'
          }
          disabled={drivers.isError}
        />
        {vehicle && (
          <p className="flex gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900 ring-1 ring-inset ring-blue-600/20">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <span>
              La mission de <span className="font-mono font-medium">{vehicle.plate_number}</span> commence : il passe « En mission » jusqu’à ce
              qu’elle soit terminée depuis sa fiche.
            </span>
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <button type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={pending} className={PRIMARY}>
            {pending ? 'Traitement…' : 'Marquer traité'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
