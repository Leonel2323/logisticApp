import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import Combobox from '../Combobox';
import { ContainerTypeTag } from '../ContainerBadges';
import { AlertIcon, CheckCircleIcon, InfoIcon, UserPlusIcon } from '../icons';
import ExitDocumentActions from './ExitDocumentActions';
import ShareDialog from './ShareDialog';
import { FIELD, FOCUS_RING, PRIMARY, SECONDARY } from './styles';
import { useExitContainer } from '../../hooks/useContainers';
import { useVehicleSearch } from '../../hooks/useVehicles';
import { driverName, useDrivers } from '../../hooks/useDrivers';
import { useClientSearch } from '../../hooks/useClientSearch';
import { useDestinationSuggestions } from '../../hooks/useExitDocuments';
import { PORTEUR_CONTAINER_TYPES, PORTEUR_TYPE, VEHICLE_TYPE_LABELS, missionRefusal } from '../../utils/vehicleTypes';
import { formatPhone } from '../../utils/phone';
import { VEHICLE_PERMIT_CATEGORIES, permitFitsVehicle } from '../../utils/driverPermit';
import { DESTINATION_TYPES, EXIT_LIMITS, EXIT_REASONS, EXPORT_REASON, OTHER_REASON, buildExitPayload, validateExitForm } from '../../utils/exits';

const EMPTY_FORM = {
  vehicleId: null,
  driverId: '',
  destinationType: '',
  destinationName: '',
  destinationAddress: '',
  reason: '',
  reasonNote: '',
  vesselName: '',
  voyageNumber: '',
  sealNumber: '',
  notes: '',
  processed: null,
  // Affectation durable proposée (véhicule sans chauffeur + chauffeur sans véhicule) : cochée par défaut.
  assignDriver: true,
};

function RequiredMark() {
  const { t } = useTranslation('exits');
  return (
    <>
      <span className="text-red-600" aria-hidden="true">
        {' '}
        *
      </span>
      <span className="sr-only"> ({t('dialog.required')})</span>
    </>
  );
}

/** Cartes à choix unique (boutons radio natifs : flèches du clavier, lecteurs d'écran). */
function ChoiceCards({ legend, name, options, value, onChange, error, errorId, columns = 'sm:grid-cols-4' }) {
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm font-medium text-slate-700">
        {legend}
        <RequiredMark />
      </legend>
      <div className={`mt-1.5 grid grid-cols-2 gap-2 ${columns}`}>
        {options.map((option) => (
          <label
            key={String(option.value)}
            className={`relative flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-focus-visible:ring-offset-1 ${
              value === option.value ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : error ? 'border-red-400 bg-white text-slate-700 hover:bg-slate-50' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={String(option.value)}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <span className="font-medium">{option.label}</span>
            {option.hint && <span className={`mt-0.5 text-xs ${value === option.value ? 'text-slate-200' : 'text-slate-500'}`}>{option.hint}</span>}
          </label>
        ))}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Étape numérotée du formulaire : le numéro guide l'œil, le titre nomme la section pour les lecteurs d'écran. */
function Step({ number, title, children }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h3 id={titleId} className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
        <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold tabular-nums text-white">
          {number}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function TextField({ id, label, value, onChange, error, maxLength, placeholder, optional, required, hint, multiline = false, rows = 2, className = '' }) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
        {required && <RequiredMark />}
        {optional && <span className="ml-1.5 text-xs font-normal text-slate-500">({optional})</span>}
      </label>
      <Tag
        id={id}
        {...(multiline ? { rows } : { type: 'text' })}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={`${FIELD} ${multiline ? 'resize-y' : ''} ${error ? 'border-red-400' : 'border-slate-300'} ${className}`}
      />
      {error ? (
        <p id={errorId} className="text-xs text-red-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** Ligne d'aide d'un véhicule proposé : type, semi-remorque, chauffeur. */
function useVehicleHint() {
  const { t } = useTranslation('exits');
  return (vehicle) =>
    [
      VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type,
      vehicle.trailer_plate_number ? t('dialog.vehicle.trailer', { plate: vehicle.trailer_plate_number }) : null,
      vehicle.driver?.full_name ?? t('dialog.vehicle.noDriver'),
    ]
      .filter(Boolean)
      .join(' · ');
}

/**
 * Véhicule attitré d'un chauffeur, s'il peut partir avec ce conteneur. La liste des chauffeurs porte la
 * plaque, le type et le statut de leur véhicule : il est proposé même hors des résultats de recherche.
 * Un véhicule que le permis du chauffeur ne permet pas n'est pas proposé non plus (le serveur
 * refuserait : 409).
 * @returns {{ vehicle: Object|null, refusal: 'busy'|'maintenance'|'unfit'|'permit'|'permitMissing'|null }}
 */
function vehicleOfDriver(driver, eligible, containerType) {
  if (!driver?.vehicle_id) return { vehicle: null, refusal: null };
  const permitRefusal = (type) => (permitFitsVehicle(driver.permit_category, type) ? null : driver.permit_category ? 'permit' : 'permitMissing');
  const listed = eligible.find((candidate) => candidate.id === driver.vehicle_id);
  if (listed) {
    const refusal = permitRefusal(listed.type);
    return { vehicle: refusal ? null : listed, refusal };
  }
  const candidate = {
    id: driver.vehicle_id,
    plate_number: driver.vehicle_plate,
    trailer_plate_number: null,
    type: driver.vehicle_type,
    status: driver.vehicle_status,
    driver_id: driver.id,
    driver: { id: driver.id, full_name: driverName(driver) },
  };
  if (candidate.status === 'en_mission') return { vehicle: null, refusal: 'busy' };
  if (candidate.status === 'maintenance') return { vehicle: null, refusal: 'maintenance' };
  if (candidate.status !== 'disponible') return { vehicle: null, refusal: null };
  if (missionRefusal(candidate, containerType)) return { vehicle: null, refusal: 'unfit' };
  const refusal = permitRefusal(candidate.type);
  return { vehicle: refusal ? null : candidate, refusal };
}

/** Contenu du formulaire : monté seulement quand la fenêtre est ouverte (les recherches ne partent pas avant). */
function ExitForm({ container, bookingId, canAssign, onClose, onDone, onBusy }) {
  const { t, i18n } = useTranslation('exits');
  const ids = useId();
  const vehicleHint = useVehicleHint();
  // « C, D ou E » / « C, D, or E » : catégories acceptées pour un type de véhicule.
  const categoriesFor = (type) => new Intl.ListFormat(i18n.language, { type: 'disjunction' }).format(VEHICLE_PERMIT_CATEGORIES[type] ?? []);
  const vehicleInputRef = useRef(null);
  const summaryRef = useRef(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [vehicle, setVehicle] = useState(null);
  // Origine de chaque choix : « manual » (saisi) ou « auto » (déduit de l'autre champ). Un choix saisi
  // n'est jamais remplacé ; un choix déduit suit l'autre champ.
  const [vehicleSource, setVehicleSource] = useState(null);
  const [driverSource, setDriverSource] = useState(null);
  // Véhicule attitré du chauffeur choisi, qui ne peut pas partir : on dit pourquoi.
  const [vehicleRefusal, setVehicleRefusal] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [apiError, setApiError] = useState(null);

  const vehicles = useVehicleSearch({ filters: { status: 'disponible' } });
  const drivers = useDrivers();
  const clients = useClientSearch('');
  const suggestions = useDestinationSuggestions();
  const exitContainer = useExitContainer();
  const pending = exitContainer.isPending;
  // La fenêtre ne se ferme pas pendant l'envoi.
  useEffect(() => {
    onBusy(pending);
    return () => onBusy(false);
  }, [pending, onBusy]);
  const containerType = container.type;
  const isFull = container.state === 'PLEIN';
  const rules = { sealRequired: isFull };

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  // Disponibles et aptes à ce conteneur ; le serveur refuserait les autres (409).
  const eligible = vehicles.vehicles.filter((candidate) => !missionRefusal(candidate, containerType));
  const porteursExcluded = !PORTEUR_CONTAINER_TYPES.includes(containerType) && vehicles.vehicles.some((candidate) => candidate.type === PORTEUR_TYPE);
  const vehicleOptions = eligible.map((candidate) => ({ value: String(candidate.id), label: candidate.plate_number, hint: vehicleHint(candidate) }));

  // Chauffeurs en service ; un chauffeur inactif ne conduit pas.
  const activeDrivers = (drivers.data ?? []).filter((driver) => driver.status !== 'inactif');
  const findDriver = (id) => activeDrivers.find((driver) => String(driver.id) === String(id));
  const driverOptions = activeDrivers.map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: [
      driver.vehicle_plate ? t('dialog.driver.drives', { plate: driver.vehicle_plate }) : t('dialog.driver.noVehicle'),
      driver.permit_category ? t('dialog.driver.permit', { category: driver.permit_category }) : t('dialog.driver.noPermit'),
      driver.phone ? formatPhone(driver.phone) : null,
    ]
      .filter(Boolean)
      .join(' · '),
  }));
  const chosenDriver = findDriver(form.driverId);

  // Chauffeur attitré du véhicule choisi, hors service : personne n'est proposé, on dit pourquoi.
  const owner = vehicle?.driver_id ? (drivers.data ?? []).find((driver) => driver.id === vehicle.driver_id) : null;
  const ownerOut =
    owner?.status === 'inactif' && form.driverId === ''
      ? t('dialog.driver.ownerOut', {
          owner: driverName(owner),
          plate: vehicle.plate_number,
          reason: t(`dialog.driver.reasons.${owner.status_reason}`, { defaultValue: t('dialog.driver.reasons.autre') }),
        })
      : null;

  // Permis du chauffeur choisi qui ne permet pas le véhicule choisi : le serveur refuserait (409).
  const permitKey =
    vehicle && chosenDriver && !permitFitsVehicle(chosenDriver.permit_category, vehicle.type) ? (chosenDriver.permit_category ? 'permit' : 'permitMissing') : null;
  const permitParams = {
    name: chosenDriver ? driverName(chosenDriver) : '',
    plate: vehicle?.plate_number ?? '',
    category: chosenDriver?.permit_category ?? '',
    required: vehicle ? categoriesFor(vehicle.type) : '',
  };
  const withPermit = (found) => (permitKey && !found.driver ? { ...found, driver: permitKey } : found);

  const isClientDestination = form.destinationType === 'client';
  const nameOptions = isClientDestination ? clients.options.map((option) => ({ value: option.label, label: option.label, hint: option.hint })) : suggestions.options;
  const nameSearch = isClientDestination ? clients : suggestions;

  // Binôme véhicule / chauffeur : remplaçant le temps d'une mission, chauffeur d'un autre véhicule,
  // ou affectation durable possible (véhicule sans chauffeur, chauffeur sans véhicule).
  let pairing = null;
  if (vehicle && chosenDriver) {
    if (vehicle.driver_id && vehicle.driver_id !== chosenDriver.id) pairing = 'substitute';
    else if (!vehicle.driver_id && chosenDriver.vehicle_id && chosenDriver.vehicle_id !== vehicle.id) pairing = 'otherVehicle';
    else if (!vehicle.driver_id && !chosenDriver.vehicle_id) pairing = canAssign ? 'assign' : 'missionOnly';
  }
  const offerAssignment = pairing === 'assign';
  const pairingNames = {
    driver: chosenDriver ? driverName(chosenDriver) : '',
    owner: vehicle?.driver?.full_name ?? '',
    plate: vehicle?.plate_number ?? '',
    other: chosenDriver?.vehicle_plate ?? '',
  };

  // Les erreurs déjà signalées se corrigent au fil de la saisie ; les nouvelles n'apparaissent qu'à l'envoi.
  // Le permis, lui, se signale dès le choix du binôme.
  const live = useMemo(() => (submitted ? validateExitForm(form, { sealRequired: isFull }) : {}), [submitted, form, isFull]);
  const checked = submitted ? live : errors;
  const shown = withPermit(checked);
  const message = (field) => (shown[field] ? t(`dialog.errors.${shown[field]}`, permitParams) : undefined);

  useEffect(() => {
    if (errors.summary) summaryRef.current?.focus();
  }, [errors]);

  function pickVehicle(next) {
    const picked = eligible.find((candidate) => String(candidate.id) === next) ?? null;
    setVehicle(picked);
    setVehicleSource(picked ? 'manual' : null);
    setVehicleRefusal(null);
    setApiError(null);
    // Par défaut, le chauffeur attitré du véhicule conduit la mission ; un chauffeur saisi reste.
    const patch = { vehicleId: picked?.id ?? null };
    if (driverSource !== 'manual') {
      const owner = picked?.driver_id ? findDriver(picked.driver_id) : null;
      patch.driverId = owner ? String(owner.id) : '';
      setDriverSource(owner ? 'auto' : null);
    }
    set(patch);
  }

  function pickDriver(next) {
    setApiError(null);
    setDriverSource(next ? 'manual' : null);
    const patch = { driverId: next };
    // Par défaut, le chauffeur part avec son véhicule attitré ; un véhicule saisi reste.
    if (vehicleSource !== 'manual') {
      const { vehicle: own, refusal } = vehicleOfDriver(findDriver(next), eligible, containerType);
      setVehicle(own);
      setVehicleSource(own ? 'auto' : null);
      setVehicleRefusal(refusal);
      patch.vehicleId = own?.id ?? null;
    }
    set(patch);
  }

  function submit(event) {
    event.preventDefault();
    setApiError(null);
    const found = withPermit(validateExitForm(form, rules));
    setSubmitted(true);
    if (Object.keys(found).length > 0) {
      setErrors({ ...found, summary: true });
      return;
    }
    setErrors({});
    // L'affectation n'est demandée que si la fenêtre la propose encore (le binôme a pu changer).
    const payload = buildExitPayload({ ...form, assignDriver: offerAssignment && form.assignDriver });
    exitContainer.mutate(
      { id: container.id, data: payload, bookingId, type: containerType, inlineError: true },
      {
        onSuccess: (result) => onDone(result),
        onError: (err) => {
          setApiError(err?.message || t('errors.exit'));
          if (err?.status === 404 || err?.status === 409) vehicles.refetch();
        },
      }
    );
  }

  // Récapitulatif seulement après un essai d'envoi (le permis, lui, est déjà signalé sous son champ).
  const invalidFields = Object.keys(submitted ? shown : checked).filter((key) => key !== 'summary');
  const refusalDriver = vehicleRefusal ? findDriver(form.driverId) : null;
  const vehicleHintText = vehicles.isError
    ? t('dialog.vehicle.hintError')
    : vehicle && vehicleSource === 'auto' && chosenDriver
      ? t('dialog.vehicle.hintFromDriver', { name: driverName(chosenDriver) })
      : porteursExcluded
        ? t('dialog.vehicle.hintPorteur', { type: containerType })
        : t('dialog.vehicle.hintDefault');
  const driverHintText = drivers.isError
    ? t('dialog.driver.hintError')
    : vehicle && driverSource === 'auto' && chosenDriver
      ? t('dialog.driver.hintFromVehicle', { plate: vehicle.plate_number })
      : t('dialog.driver.hintDefault');
  const infos = [
    vehicle ? t('dialog.missionInfo', { plate: vehicle.plate_number }) : null,
    pairing && pairing !== 'assign' ? t(`dialog.pairing.${pairing}`, pairingNames) : null,
  ].filter(Boolean);
  const notesLength = form.notes.length;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {/* Informations du conteneur, déjà chargées : rien à ressaisir. */}
      <div role="group" aria-label={t('dialog.container.label')} className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-[auto_auto_auto_minmax(0,1fr)] sm:gap-x-8">
          <div>
            <dt className="text-xs font-medium text-slate-500">{t('dialog.container.type')}</dt>
            <dd className="mt-1">
              <ContainerTypeTag type={container.type} />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">{t('dialog.container.state')}</dt>
            <dd className="mt-1 inline-flex items-center gap-1.5 font-medium text-slate-900">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${isFull ? 'bg-slate-700' : 'border border-slate-500 bg-white'}`} />
              {container.state ? t(`containerStates.${container.state}`, { defaultValue: container.state }) : t('dialog.container.none')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">{t('dialog.container.booking')}</dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">{container.booking?.booking_number ?? t('dialog.container.none')}</dd>
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <dt className="text-xs font-medium text-slate-500">{t('dialog.container.shipper')}</dt>
            <dd className="mt-1 break-words font-medium text-slate-900">{container.client?.name ?? container.booking?.client_name ?? t('dialog.container.none')}</dd>
          </div>
        </dl>
      </div>

      {invalidFields.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} role="alert" aria-labelledby={`${ids}-summary`} className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200 focus:outline-none">
          <p id={`${ids}-summary`} className="font-medium">
            {t('dialog.errors.summary')}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {invalidFields.map((field) => (
              <li key={field}>{message(field)}</li>
            ))}
          </ul>
        </div>
      )}

      <Step number={1} title={t('dialog.sections.transport')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Combobox
            id={`${ids}-vehicle`}
            inputRef={vehicleInputRef}
            label={t('dialog.vehicle.label')}
            required
            error={message('vehicle')}
            value={vehicle ? String(vehicle.id) : ''}
            selectedLabel={vehicle?.plate_number ?? null}
            options={vehicleOptions}
            onSearch={vehicles.onSearch}
            loading={vehicles.isLoading || vehicles.searching}
            onChange={pickVehicle}
            placeholder={t('dialog.vehicle.placeholder')}
            emptyMessage={t('dialog.vehicle.empty')}
            hint={vehicleHintText}
            disabled={vehicles.isError}
          />
          <Combobox
            id={`${ids}-driver`}
            label={t('dialog.driver.label')}
            required
            error={message('driver')}
            value={form.driverId}
            selectedLabel={chosenDriver ? driverName(chosenDriver) : null}
            options={driverOptions}
            loading={drivers.isLoading}
            onChange={pickDriver}
            placeholder={t('dialog.driver.placeholder')}
            emptyMessage={t('dialog.driver.empty')}
            hint={driverHintText}
            disabled={drivers.isError}
          />
        </div>
        {vehicleRefusal && refusalDriver && (
          <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/25">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              {t(`dialog.vehicle.refusal.${vehicleRefusal}`, {
                name: driverName(refusalDriver),
                plate: refusalDriver.vehicle_plate,
                type: containerType,
                category: refusalDriver.permit_category ?? '',
                required: categoriesFor(refusalDriver.vehicle_type),
              })}
            </span>
          </p>
        )}
        {ownerOut && (
          <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-600/25">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>{ownerOut}</span>
          </p>
        )}
        {offerAssignment && (
          <label
            className={`flex cursor-pointer gap-3 rounded-lg border px-3 py-3 transition has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-focus-visible:ring-offset-1 ${
              form.assignDriver ? 'border-slate-900 bg-slate-50' : 'border-slate-300 bg-white hover:bg-slate-50'
            }`}
          >
            <input
              type="checkbox"
              checked={form.assignDriver}
              onChange={(event) => set({ assignDriver: event.target.checked })}
              aria-labelledby={`${ids}-assign-title`}
              aria-describedby={`${ids}-assign-hint`}
              className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-slate-900"
            />
            <span className="min-w-0">
              <span id={`${ids}-assign-title`} className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                <UserPlusIcon className="h-4 w-4 shrink-0 text-slate-600" />
                {t('dialog.assign.label', pairingNames)}
              </span>
              <span id={`${ids}-assign-hint`} className="mt-0.5 block text-xs text-slate-600">
                {t('dialog.assign.hint', pairingNames)}
              </span>
            </span>
          </label>
        )}
        {infos.length > 0 && (
          <div className="flex gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900 ring-1 ring-inset ring-blue-600/20">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <ul className="space-y-1">
              {infos.map((info) => (
                <li key={info}>{info}</li>
              ))}
            </ul>
          </div>
        )}
      </Step>

      <Step number={2} title={t('dialog.sections.destination')}>
        <ChoiceCards
          legend={t('dialog.destinationType.legend')}
          name={`${ids}-destination-type`}
          options={DESTINATION_TYPES.map((value) => ({ value, label: t(`destinationTypes.${value}`) }))}
          value={form.destinationType}
          onChange={(value) => set({ destinationType: value })}
          error={message('destinationType')}
          errorId={`${ids}-destination-type-error`}
        />
        <Combobox
          id={`${ids}-destination-name`}
          label={t('dialog.destinationName.label')}
          required
          creatable
          error={message('destinationName')}
          value={form.destinationName}
          selectedLabel={form.destinationName || null}
          options={nameOptions}
          onSearch={nameSearch.onSearch}
          loading={nameSearch.loading}
          onChange={(next) => set({ destinationName: next.slice(0, EXIT_LIMITS.destinationName) })}
          placeholder={isClientDestination ? t('dialog.destinationName.placeholderClient') : t('dialog.destinationName.placeholder')}
          emptyMessage={t('dialog.destinationName.empty')}
          hint={isClientDestination ? t('dialog.destinationName.hintClient') : t('dialog.destinationName.hint')}
        />
        <TextField
          id={`${ids}-address`}
          label={t('dialog.destinationAddress.label')}
          value={form.destinationAddress}
          onChange={(value) => set({ destinationAddress: value })}
          maxLength={EXIT_LIMITS.destinationAddress}
          placeholder={t('dialog.destinationAddress.placeholder')}
          optional={t('dialog.optional')}
        />
      </Step>

      <Step number={3} title={t('dialog.sections.reason')}>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-reason`} className="text-sm font-medium text-slate-700">
            {t('dialog.reason.label')}
            <RequiredMark />
          </label>
          <select
            id={`${ids}-reason`}
            value={form.reason}
            aria-required="true"
            aria-invalid={message('reason') ? true : undefined}
            aria-describedby={message('reason') ? `${ids}-reason-error` : undefined}
            onChange={(event) => set({ reason: event.target.value })}
            className={`${FIELD} cursor-pointer ${message('reason') ? 'border-red-400' : 'border-slate-300'}`}
          >
            <option value="">{t('dialog.reason.placeholder')}</option>
            {EXIT_REASONS.map((value) => (
              <option key={value} value={value}>
                {t(`reasons.${value}`)}
              </option>
            ))}
          </select>
          {message('reason') && (
            <p id={`${ids}-reason-error`} className="text-xs text-red-700">
              {message('reason')}
            </p>
          )}
        </div>
        {form.reason === OTHER_REASON && (
          <TextField
            id={`${ids}-reason-note`}
            label={t('dialog.reason.note')}
            value={form.reasonNote}
            onChange={(value) => set({ reasonNote: value })}
            maxLength={EXIT_LIMITS.reasonNote}
            placeholder={t('dialog.reason.notePlaceholder')}
            required
            error={message('reasonNote')}
          />
        )}
        {form.reason === EXPORT_REASON && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id={`${ids}-vessel`}
              label={t('dialog.export.vessel')}
              value={form.vesselName}
              onChange={(value) => set({ vesselName: value })}
              maxLength={EXIT_LIMITS.vesselName}
              placeholder={t('dialog.export.vesselPlaceholder')}
              required
              error={message('vesselName')}
              hint={t('dialog.export.hint')}
            />
            <TextField
              id={`${ids}-voyage`}
              label={t('dialog.export.voyage')}
              value={form.voyageNumber}
              onChange={(value) => set({ voyageNumber: value })}
              maxLength={EXIT_LIMITS.voyageNumber}
              placeholder={t('dialog.export.voyagePlaceholder')}
              optional={t('dialog.optional')}
            />
          </div>
        )}
      </Step>

      <Step number={4} title={t('dialog.sections.control')}>
        <TextField
          id={`${ids}-seal`}
          label={t('dialog.seal.label')}
          value={form.sealNumber}
          // Un plomb se lit en capitales (comme sur le bon) : la saisie suit.
          onChange={(value) => set({ sealNumber: value.toUpperCase() })}
          maxLength={EXIT_LIMITS.sealNumber}
          placeholder={t('dialog.seal.placeholder')}
          required={isFull}
          optional={isFull ? undefined : t('dialog.optional')}
          error={message('sealNumber')}
          hint={isFull ? t('dialog.seal.hintFull') : t('dialog.seal.hintEmpty')}
          className="font-mono uppercase tracking-wide"
        />
        <div className="flex flex-col gap-1">
          <div className="flex items-end justify-between gap-3">
            <label htmlFor={`${ids}-notes`} className="text-sm font-medium text-slate-700">
              {t('dialog.notes.label')}
              <RequiredMark />
            </label>
            <button
              type="button"
              onClick={() => set({ notes: t('dialog.notes.rasValue') })}
              aria-label={t('dialog.notes.rasLabel')}
              className={`inline-flex min-h-9 cursor-pointer items-center rounded-full border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 max-sm:min-h-11 ${FOCUS_RING}`}
            >
              {t('dialog.notes.ras')}
            </button>
          </div>
          <textarea
            id={`${ids}-notes`}
            rows={3}
            value={form.notes}
            maxLength={EXIT_LIMITS.notes}
            placeholder={t('dialog.notes.placeholder')}
            aria-required="true"
            aria-invalid={message('notes') ? true : undefined}
            aria-describedby={`${message('notes') ? `${ids}-notes-error` : `${ids}-notes-hint`} ${ids}-notes-count`}
            onChange={(event) => set({ notes: event.target.value })}
            className={`${FIELD} resize-y ${message('notes') ? 'border-red-400' : 'border-slate-300'}`}
          />
          <div className="flex items-start justify-between gap-3">
            {message('notes') ? (
              <p id={`${ids}-notes-error`} className="text-xs text-red-700">
                {message('notes')}
              </p>
            ) : (
              <p id={`${ids}-notes-hint`} className="text-xs text-slate-500">
                {t('dialog.notes.hint')}
              </p>
            )}
            <p id={`${ids}-notes-count`} className={`shrink-0 text-xs tabular-nums ${notesLength >= EXIT_LIMITS.notes ? 'text-amber-700' : 'text-slate-500'}`}>
              {t('dialog.notes.count', { count: notesLength, max: EXIT_LIMITS.notes })}
            </p>
          </div>
        </div>
      </Step>

      <Step number={5} title={t('dialog.sections.processing')}>
        <ChoiceCards
          legend={t('dialog.processed.legend')}
          name={`${ids}-processed`}
          columns="sm:grid-cols-2"
          options={[
            { value: true, label: t('dialog.processed.yes'), hint: t('dialog.processed.yesHint') },
            { value: false, label: t('dialog.processed.no'), hint: t('dialog.processed.noHint') },
          ]}
          value={form.processed}
          onChange={(value) => set({ processed: value })}
          error={message('processed')}
          errorId={`${ids}-processed-error`}
        />
      </Step>

      {apiError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          {apiError}
        </p>
      )}
      {/* Actions toujours visibles au bas de la fenêtre, même au milieu d'un long formulaire. */}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 grid grid-cols-2 gap-2 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur-sm sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:flex sm:justify-end sm:gap-3 sm:px-6">
        <button type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
          {t('dialog.cancel')}
        </button>
        <button type="submit" disabled={pending || vehicles.isError} className={PRIMARY}>
          {pending ? t('dialog.submitting') : t('dialog.submit')}
        </button>
      </div>
    </form>
  );
}

/** Écran de réussite : le bon est émis, on le télécharge, l'imprime ou le partage tout de suite. */
function ExitSuccess({ result, onShare, onClose }) {
  const { t } = useTranslation('exits');
  const summaryRef = useRef(null);
  // Le formulaire a disparu avec le focus : on le pose sur la confirmation (annoncée aux lecteurs d'écran).
  useEffect(() => {
    summaryRef.current?.focus();
  }, []);
  const { exit_document: document, container, driver_assignment: assignment } = result;
  const treated = container?.status === 'traite' || document.processed;
  return (
    <div className="space-y-5">
      <div ref={summaryRef} tabIndex={-1} role="status" className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 focus:outline-none">
        <CheckCircleIcon className="mt-0.5 h-6 w-6 text-emerald-700" />
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">{t('success.number')}</p>
          <p className="font-mono text-lg font-semibold text-slate-900">{document.document_number}</p>
          <p className="mt-1 text-sm text-slate-700">{treated ? t('success.statusTreated') : t('success.statusInProgress')}</p>
          {assignment && (
            <p className="mt-1 text-sm text-slate-700">{t('success.assigned', { driver: assignment.driver_name, plate: assignment.plate_number })}</p>
          )}
        </div>
      </div>
      <ExitDocumentActions document={document} onShare={onShare} primary />
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className={SECONDARY}>
          {t('success.done')}
        </button>
      </div>
    </div>
  );
}

/**
 * Sortie d'un conteneur (mouvement OUT) : avec quel véhicule et quel chauffeur (liés : l'un propose
 * l'autre), où il va, pourquoi, son plomb et les observations, et s'il est traité. Les informations du
 * conteneur sont déjà chargées. Réussite : le bon de sortie numéroté est émis ; la fenêtre propose
 * aussitôt de le télécharger (PDF), l'imprimer ou le partager avec le chauffeur. Le serveur reste juge :
 * son refus s'affiche dans la fenêtre, et la liste des véhicules est relue.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {{ id: number, container_number: string, type: string, state?: string, booking?: Object, client?: Object }|null} props.container
 * @param {string|number} [props.bookingId] - Fiche d'un booking : ses stats bougent tout de suite.
 * @param {boolean} [props.canShare=true] - peut partager le bon (containers:process)
 * @param {boolean} [props.canAssign=false] - peut affecter durablement un chauffeur (vehicles:assign)
 * @param {() => void} props.onClose
 */
export default function ExitContainerDialog({ open, container, bookingId, canShare = true, canAssign = false, onClose }) {
  const { t } = useTranslation('exits');
  const [result, setResult] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Chaque ouverture repart d'un formulaire vide.
  useEffect(() => {
    if (open) {
      setResult(null);
      setSharing(false);
    }
  }, [open, container?.id]);

  if (!container) return null;

  return (
    <>
      <Modal
        open={open && !sharing}
        title={result ? t(result.exit_document.processed ? 'success.titleTreated' : 'success.title') : t('dialog.title', { number: container.container_number })}
        description={result ? t('success.description', { number: result.exit_document.document_number }) : t('dialog.description')}
        onClose={onClose}
        busy={busy}
        size={result ? 'lg' : 'xl'}
      >
        {result ? (
          <ExitSuccess result={result} onShare={canShare ? () => setSharing(true) : undefined} onClose={onClose} />
        ) : (
          <ExitForm container={container} bookingId={bookingId} canAssign={canAssign} onClose={onClose} onDone={setResult} onBusy={setBusy} />
        )}
      </Modal>
      <ShareDialog open={open && sharing} document={result?.exit_document ?? null} onClose={() => setSharing(false)} />
    </>
  );
}
