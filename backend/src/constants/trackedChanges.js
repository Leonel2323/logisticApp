// Champs dont une modification par un autre compte est signalée à l'auteur de l'enregistrement
// (journal d'audit → notificationService). Seules les informations importantes : ni les champs
// techniques (dates de mise à jour), ni ce qui a son propre suivi (statut d'un véhicule, chauffeur
// affecté, traitement d'un conteneur). Les pleins de carburant ont leur liste dans
// fuelController (AUDITED_FIELDS), les bookings dans bookingModel (SNAPSHOT_FIELDS).
const TRACKED_FIELDS = Object.freeze({
  containers: Object.freeze([
    'container_number',
    'type',
    'state',
    'category',
    'booking_id',
    'client_id',
    'consignee_client_id',
    'merchandise',
    'arrival_datetime',
  ]),
  clients: Object.freeze([
    'name',
    'code',
    'type',
    'phone',
    'phone_2',
    'email',
    'country',
    'region',
    'city',
    'street',
    'niu',
    'rccm',
    'cni_number',
  ]),
  vehicles: Object.freeze(['plate_number', 'trailer_plate_number', 'type', 'brand', 'model', 'year', 'mileage']),
  drivers: Object.freeze(['first_name', 'last_name', 'phone', 'email', 'permit_number', 'permit_category', 'permit_expiry', 'status']),
});

module.exports = { TRACKED_FIELDS };
