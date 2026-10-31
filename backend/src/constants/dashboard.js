// Source unique des règles du tableau de bord (service, validation Joi, tests).

// Période par défaut : les 30 derniers jours, aujourd'hui compris (heure de Douala). Une période
// choisie va de 1 jour à un an : au-delà, les séries par jour deviendraient inutilement lourdes.
const DEFAULT_PERIOD_DAYS = 30;
const MAX_PERIOD_DAYS = 366;

// Cache en mémoire : chaque indicateur est gardé 5 minutes. Le nombre d'entrées est borné
// (les périodes viennent de l'utilisateur) : au-delà, les plus anciennes sont évincées.
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

// Classements et listes : bornes fixes, la réponse ne grossit jamais avec les données.
const TOP_LIMIT = 5;
const ALERT_LIST_LIMIT = 50;
const ACTIVITY_LIMIT = 10;

// Alertes. Un véhicule est signalé après 7 jours de maintenance.
const MAINTENANCE_ALERT_DAYS = 7;

// Conteneurs sur le parc par type : au-dessus du seuil, le stock est dit critique (immobilisation
// au port). Seuils de départ à ajuster avec l'exploitation, un par type de conteneur.
const STOCK_ALERT_THRESHOLDS = Object.freeze({ '40HC': 100, '40FT': 100, '20FT': 100, '10FT': 100 });

// Montants en francs CFA (CEMAC) ; code ISO 4217 : indépendant de la langue d'affichage.
const CURRENCY = 'XAF';

// Les réponses ne portent aucun libellé : seulement des codes et des nombres. L'écran les traduit.
// Permission exigée pour chaque bloc ; un bloc non autorisé est absent de la réponse.
const STATS_PERMISSIONS = Object.freeze({
  bookings: 'bookings:read',
  containers: 'containers:read',
  clients: 'clients:read',
  vehicles: 'vehicles:read',
  drivers: 'drivers:read',
  sales: 'sales:read',
  cash: 'cash:read',
});

const CHART_PERMISSIONS = Object.freeze({
  ca_evolution_30j: 'sales:read',
  containers_par_type: 'containers:read',
  containers_par_etat: 'containers:read',
  mouvements_in_out_30j: 'movements:read',
  top5_clients_ca: 'sales:read',
  top5_vehicles_missions: 'vehicles:read',
});

const ALERT_PERMISSIONS = Object.freeze({
  bookings_en_retard: 'bookings:read',
  permis_expires: 'drivers:read',
  permis_expirant_30j: 'drivers:read',
  vehicles_maintenance_7j: 'vehicles:read',
  stock_containers_critique: 'containers:read',
});

const ACTIVITY_PERMISSIONS = Object.freeze({
  derniers_containers_traites: 'containers:read',
  derniers_bookings: 'bookings:read',
});

// ---------------------------------------------------------------------------
// Pilotage opérationnel (GET /dashboard/operations…) : clients, bookings, conteneurs, mouvements.
// ---------------------------------------------------------------------------

// Pas des séries de mouvements selon la longueur de la période : un point par jour jusqu'à deux
// mois, par semaine (lundi) jusqu'à six mois, par mois au-delà. Le graphique reste lisible.
const SERIES_DAY_MAX_DAYS = 62;
const SERIES_WEEK_MAX_DAYS = 183;

// Échéance proche : un booking qui a encore des conteneurs à enlever et dont la date de fin tombe
// dans les 7 prochains jours (aujourd'hui compris). Règle explicable, pas une prévision.
const DUE_SOON_DAYS = 7;

// Listes du pilotage : bornées, la réponse ne grossit jamais avec les données.
const OPERATIONS_LIST_LIMIT = 20;
const OLDEST_ON_YARD_LIMIT = 5;
const TOP_CLIENTS_LIMIT = 5;

// Gravité de chaque alerte, de la plus urgente à la moins urgente (ordre d'affichage) :
// - critical : un engagement est déjà manqué ;
// - high     : une action est attendue maintenant ;
// - medium   : une donnée manque ou se contredit, le suivi en souffre.
const OPERATIONS_ALERTS = Object.freeze([
  { key: 'bookings_en_retard', severity: 'critical', permission: 'bookings:read' },
  { key: 'bookings_echeance_proche', severity: 'high', permission: 'bookings:read' },
  { key: 'sorties_a_finaliser', severity: 'high', permission: 'containers:read' },
  // Facturation : seuils (jours) lus dans les Paramètres (`alert_thresholds`).
  { key: 'factures_impayees', severity: 'high', permission: 'billing:read', billing: true },
  { key: 'pieces_manquantes', severity: 'high', permission: 'billing:read', billing: true },
  { key: 'bookings_sans_echeance', severity: 'medium', permission: 'bookings:read' },
  { key: 'bookings_surcharges', severity: 'medium', permission: 'bookings:read' },
  { key: 'conteneurs_sans_client', severity: 'medium', permission: 'containers:read' },
  { key: 'cautions_a_recuperer', severity: 'medium', permission: 'billing:read', billing: true },
]);

const OPERATIONS_PERMISSIONS = Object.freeze({
  bookings: 'bookings:read',
  containers: 'containers:read',
  movements: 'movements:read',
  clients: 'clients:read',
  facturation: 'billing:read',
});

const OPERATIONS_ACTIVITY_PERMISSIONS = Object.freeze({
  derniers_mouvements: 'movements:read',
  derniers_bookings: 'bookings:read',
});

module.exports = {
  SERIES_DAY_MAX_DAYS,
  SERIES_WEEK_MAX_DAYS,
  DUE_SOON_DAYS,
  OPERATIONS_LIST_LIMIT,
  OLDEST_ON_YARD_LIMIT,
  TOP_CLIENTS_LIMIT,
  OPERATIONS_ALERTS,
  OPERATIONS_PERMISSIONS,
  OPERATIONS_ACTIVITY_PERMISSIONS,
  DEFAULT_PERIOD_DAYS,
  MAX_PERIOD_DAYS,
  CACHE_TTL_MS,
  CACHE_MAX_ENTRIES,
  TOP_LIMIT,
  ALERT_LIST_LIMIT,
  ACTIVITY_LIMIT,
  MAINTENANCE_ALERT_DAYS,
  STOCK_ALERT_THRESHOLDS,
  CURRENCY,
  STATS_PERMISSIONS,
  CHART_PERMISSIONS,
  ALERT_PERMISSIONS,
  ACTIVITY_PERMISSIONS,
};
