// Source unique des valeurs de conteneur (validation Joi, filtres, stats des bookings,
// import Excel, seed). Doit rester aligné sur les contraintes en base :
// containers_type_check, containers_state_check, containers_category_check.
// L'ordre de CONTAINER_TYPES est celui des lignes de stats d'un booking.
const CONTAINER_TYPES = Object.freeze(['40HC', '40FT', '20FT', '10FT']);
const CONTAINER_STATES = Object.freeze(['PLEIN', 'VIDE']);
const CONTAINER_CATEGORIES = Object.freeze(['standard', 'reefer', 'open_top', 'flat_rack', 'conteneur_citerne']);
const DEFAULT_CONTAINER_CATEGORY = 'standard';

// Cycle de vie (migration 20261026000001, contraintes containers_status_check et
// container_movements_source_check) :
// - en_attente : arrivé sur le parc (mouvement IN), rien n'est encore sorti ;
// - en_cours   : au moins une sortie (OUT) enregistrée, le traitement n'est pas terminé ;
// - traite     : terminé ; exige que le dernier mouvement soit une sortie (OUT).
// Un mouvement IN / OUT alterne : sa séquence est impaire pour une arrivée, paire pour une sortie.
const CONTAINER_STATUSES = Object.freeze(['en_attente', 'en_cours', 'traite']);
const DEFAULT_CONTAINER_STATUS = 'en_attente';
const MOVEMENT_TYPES = Object.freeze(['IN', 'OUT']);
// Origine d'un mouvement : saisie dans l'application (véhicule et chauffeur exigés pour une sortie),
// import de fichier (historique, véhicule facultatif) ou reconstitué par la migration.
const MOVEMENT_SOURCES = Object.freeze(['app', 'import', 'migration']);

module.exports = {
  CONTAINER_TYPES,
  CONTAINER_STATES,
  CONTAINER_CATEGORIES,
  DEFAULT_CONTAINER_CATEGORY,
  CONTAINER_STATUSES,
  DEFAULT_CONTAINER_STATUS,
  MOVEMENT_TYPES,
  MOVEMENT_SOURCES,
};
