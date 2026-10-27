// Brouillons de création (« Continuer plus tard ») : formulaires concernés et permission de
// création exigée pour chacun. DRAFT_RESOURCES doit rester aligné sur la contrainte
// form_drafts_resource_check (dernière version : migration 20261101000001) : un test le vérifie.
const DRAFT_PERMISSIONS = Object.freeze({
  bookings: 'bookings:create',
  containers: 'containers:create',
  clients: 'clients:create',
  vehicles: 'vehicles:create',
  drivers: 'drivers:create',
  fuel: 'fuel:create',
  billing_files: 'billing:create',
});
const DRAFT_RESOURCES = Object.freeze(Object.keys(DRAFT_PERMISSIONS));

// Au plus 20 brouillons par formulaire et par compte ; 64 Ko de saisie par brouillon.
const DRAFTS_PER_RESOURCE_MAX = 20;
const DRAFT_DATA_MAX_BYTES = 65536;
const DRAFT_LABEL_MAX = 120;
// Champs d'un brouillon : au plus 60, valeurs simples (texte de 2000 caractères au plus).
const DRAFT_FIELDS_MAX = 60;
const DRAFT_VALUE_MAX = 2000;

module.exports = {
  DRAFT_PERMISSIONS,
  DRAFT_RESOURCES,
  DRAFTS_PER_RESOURCE_MAX,
  DRAFT_DATA_MAX_BYTES,
  DRAFT_LABEL_MAX,
  DRAFT_FIELDS_MAX,
  DRAFT_VALUE_MAX,
};
