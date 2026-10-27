// Sortie d'un conteneur : mêmes valeurs que le backend (constants/exits.js) — un test le vérifie.
// Les libellés sont dans i18n/locales/{fr,en}/exits.json (clés destinationTypes.*, reasons.*).

export const DESTINATION_TYPES = ['client', 'parc', 'terminal', 'autre'];
export const EXIT_REASONS = ['livraison', 'export', 'transfert', 'retour_vide', 'autre'];
export const EXPORT_REASON = 'export';
export const OTHER_REASON = 'autre';

// Longueurs des colonnes (le bon tient sur une page).
export const EXIT_LIMITS = {
  destinationName: 150,
  destinationAddress: 255,
  reasonNote: 255,
  vesselName: 100,
  voyageNumber: 50,
  sealNumber: 50,
  notes: 500,
};

// Durées proposées pour un lien de partage (heures) ; 72 h par défaut. Le serveur accepte de 1 h à 30 jours.
export const SHARE_DURATIONS = [
  { hours: 24, key: 'day' },
  { hours: 72, key: 'threeDays' },
  { hours: 168, key: 'week' },
  { hours: 720, key: 'month' },
];
export const DEFAULT_SHARE_HOURS = 72;

/**
 * Corps envoyé au serveur pour une sortie : champs vides retirés, navire et voyage seulement pour un export,
 * précision du motif seulement pour « autre » (le serveur refuse le reste).
 */
export function buildExitPayload(form) {
  const text = (value) => {
    const trimmed = String(value ?? '').trim();
    return trimmed === '' ? undefined : trimmed;
  };
  const isExport = form.reason === EXPORT_REASON;
  const payload = {
    vehicle_id: form.vehicleId,
    driver_id: form.driverId ? Number(form.driverId) : undefined,
    destination_type: form.destinationType,
    destination_name: text(form.destinationName),
    destination_address: text(form.destinationAddress),
    reason: form.reason,
    reason_note: form.reason === OTHER_REASON ? text(form.reasonNote) : undefined,
    vessel_name: isExport ? text(form.vesselName) : undefined,
    voyage_number: isExport ? text(form.voyageNumber) : undefined,
    seal_number: text(form.sealNumber),
    notes: text(form.notes),
    processed: form.processed,
    // Affectation durable du chauffeur au véhicule : seulement demandée, et avec un chauffeur choisi.
    assign_driver: form.assignDriver && form.driverId ? true : undefined,
  };
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
}

// Observations : « RAS » (rien à signaler) au minimum, comme le serveur.
export const NOTES_MIN_LENGTH = 3;

/**
 * Erreurs de saisie avant l'envoi (le serveur reste juge). Renvoie { champ: clé de traduction } ; vide = valide.
 * Clés : exits:dialog.errors.<clé>. `sealRequired` : conteneur plein, il part plombé.
 */
export function validateExitForm(form, { sealRequired = false } = {}) {
  const errors = {};
  const filled = (value) => String(value ?? '').trim();
  if (!form.vehicleId) errors.vehicle = 'vehicle';
  if (!form.driverId) errors.driver = 'driver';
  if (!form.destinationType) errors.destinationType = 'destinationType';
  if (!filled(form.destinationName)) errors.destinationName = 'destinationName';
  if (!form.reason) errors.reason = 'reason';
  if (form.reason === OTHER_REASON && !filled(form.reasonNote)) errors.reasonNote = 'reasonNote';
  if (form.reason === EXPORT_REASON && !filled(form.vesselName)) errors.vesselName = 'vesselName';
  if (sealRequired && !filled(form.sealNumber)) errors.sealNumber = 'sealNumber';
  const notes = filled(form.notes);
  if (!notes) errors.notes = 'notes';
  else if (notes.length < NOTES_MIN_LENGTH) errors.notes = 'notesShort';
  if (form.processed !== true && form.processed !== false) errors.processed = 'processed';
  return errors;
}
