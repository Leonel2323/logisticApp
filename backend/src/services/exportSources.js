// Ce qu'exporte chaque module : les filtres de son écran (schéma Joi de la liste), ses lignes (la
// fonction de liste de l'écran : même ordre, mêmes règles, mêmes droits), sa synthèse (les cartes de
// l'écran) et ses colonnes. Une colonne est typée (texte, nombre, date…) : le PDF la met en forme,
// l'Excel garde la valeur exploitable (un nombre reste un nombre).
const bookingModel = require('../models/bookingModel');
const containerModel = require('../models/containerModel');
const clientModel = require('../models/clientModel');
const vehicleModel = require('../models/vehicleModel');
const driverModel = require('../models/driverModel');
const fuelModel = require('../models/fuelModel');
const bookingValidation = require('../validations/bookingValidation');
const containerValidation = require('../validations/containerValidation');
const clientValidation = require('../validations/clientValidation');
const vehicleValidation = require('../validations/vehicleValidation');
const driverValidation = require('../validations/driverValidation');
const fuelValidation = require('../validations/fuelValidation');
const { hasPermission } = require('../config/permissions');
const { MAX_EXPORT_ROWS } = require('../constants/exports');

/** Une seule page, au plafond : le total réel (pagination) dit s'il est dépassé. */
const PAGE = { page: 1, limit: MAX_EXPORT_ROWS };
const fromPage = ({ data, pagination }) => ({ rows: data, total: pagination.total });
const join = (...parts) => parts.filter((part) => part !== null && part !== undefined && part !== '').join(' ');
const pick = (map, key) => (key === null || key === undefined ? null : (map[key] ?? key));

// Types : text, mono (numéros), number, date (AAAA-MM-JJ), datetime (instant).
const col = (key, weight, type, value) => ({ key, weight, type, value });

const SOURCES = {
  bookings: {
    schema: bookingValidation.list,
    // Filtre → table de libellés de ses valeurs (sinon la valeur est affichée telle quelle).
    filterValues: { status: 'bookingStatus' },
    load: async (filters) => fromPage(await bookingModel.findAll({ ...filters, ...PAGE })),
    async summary() {
      const stats = await bookingModel.getListStats();
      return [
        ['total', stats.total],
        ['en_attente', stats.by_status.en_attente],
        ['en_cours', stats.by_status.en_cours],
        ['retard', stats.by_status.retard],
        ['cloture', stats.by_status.cloture],
        ['remaining', stats.remaining_containers],
      ];
    },
    columns: () => [
      col('booking_number', 1.3, 'mono', (row) => row.booking_number),
      col('shipping_company', 1.1, 'text', (row) => row.shipping_company),
      col('client', 1.8, 'text', (row) => row.client_name),
      col('start_date', 0.9, 'date', (row) => row.start_date),
      col('end_date', 0.9, 'date', (row) => row.end_date),
      col('planned', 0.7, 'number', (row) => row.planned_quantity),
      col('attached', 0.8, 'number', (row) => row.attached_count),
      col('status', 0.9, 'text', (row, L) => pick(L.values.bookingStatus, row.status)),
      col('delay', 0.9, 'text', (row, L) => (row.status === 'retard' && row.days_past_end > 0 ? L.daysLate.replace('{count}', row.days_past_end) : null)),
    ],
  },

  containers: {
    schema: containerValidation.list,
    filterValues: { status: 'containerStatus', state: 'state', movement: 'movement', category: 'category' },
    load: async (filters) => fromPage(await containerModel.findAll({ ...filters, ...PAGE })),
    async summary() {
      const stats = await containerModel.getListStats();
      return [
        ['total', stats.total],
        ['en_attente', stats.by_status.en_attente],
        ['en_cours', stats.by_status.en_cours],
        ['traite', stats.by_status.traite],
        ['on_yard', stats.by_movement.IN],
        ['full', stats.by_state.PLEIN],
      ];
    },
    columns: () => [
      col('container_number', 1.3, 'mono', (row) => row.container_number),
      col('type', 0.6, 'text', (row) => row.type),
      col('state', 0.6, 'text', (row, L) => pick(L.values.state, row.state)),
      col('category', 0.9, 'text', (row, L) => pick(L.values.category, row.category)),
      col('merchandise', 1.1, 'text', (row) => row.merchandise),
      col('booking', 1.1, 'mono', (row) => row.booking_number),
      // Expéditeur : le client du conteneur, sinon celui de son booking (comme l'écran).
      col('shipper', 1.5, 'text', (row) => row.client_name ?? row.booking_client_name),
      col('consignee', 1.3, 'text', (row) => row.consignee_name),
      col('status', 0.8, 'text', (row, L) => pick(L.values.containerStatus, row.status)),
      col('movement', 0.9, 'text', (row, L) => pick(L.values.movement, row.last_movement_type)),
      col('movement_at', 1.1, 'datetime', (row) => row.last_movement_at),
    ],
  },

  clients: {
    schema: clientValidation.list,
    filterValues: { type: 'clientType' },
    load: async (filters) => fromPage(await clientModel.findPaginated({ ...filters, ...PAGE })),
    async summary() {
      const stats = await clientModel.getListStats();
      return [['total', stats.total], ...Object.entries(stats.by_type)];
    },
    columns: () => [
      col('code', 0.8, 'mono', (row) => row.code),
      col('name', 1.8, 'text', (row) => row.name),
      col('type', 0.9, 'text', (row, L) => pick(L.values.clientType, row.type)),
      // Numéros E.164 complets, jamais tronqués : la colonne est large, la cellule passe à la ligne.
      col('phone', 1.1, 'mono', (row) => row.phone),
      col('phone_2', 1.1, 'mono', (row) => row.phone_2),
      col('email', 1.7, 'text', (row) => row.email),
      col('city', 0.9, 'text', (row) => row.city),
      col('region', 0.9, 'text', (row) => row.region),
      col('country', 0.8, 'text', (row) => row.country),
    ],
  },

  vehicles: {
    schema: vehicleValidation.list,
    filterValues: { type: 'vehicleType', status: 'vehicleStatus', has_driver: 'boolean' },
    load: async (filters) => fromPage(await vehicleModel.findAll({ ...filters, ...PAGE })),
    async summary() {
      const stats = await vehicleModel.getStats();
      return [
        ['total', stats.total],
        ['available', stats.available],
        ['in_mission', stats.in_mission],
        ['in_maintenance', stats.in_maintenance],
        ['with_driver', stats.with_driver],
      ];
    },
    columns: () => [
      col('plate_number', 1, 'mono', (row) => row.plate_number),
      col('trailer_plate_number', 1, 'mono', (row) => row.trailer_plate_number),
      col('type', 1.4, 'text', (row, L) => pick(L.values.vehicleType, row.type)),
      col('brand', 1.2, 'text', (row) => join(row.brand, row.model) || null),
      col('year', 0.6, 'number', (row) => row.year),
      col('mileage', 0.9, 'number', (row) => (row.mileage === null || row.mileage === undefined ? null : Number(row.mileage))),
      col('status', 1, 'text', (row, L) => pick(L.values.vehicleStatus, row.status)),
      col('driver', 1.3, 'text', (row) => row.driver?.full_name ?? null),
      col('missions', 0.7, 'number', (row) => row.missions_count),
    ],
  },

  drivers: {
    schema: driverValidation.list,
    filterValues: { status: 'driverStatus', status_reason: 'statusReason', permit_status: 'permitStatus', has_vehicle: 'boolean' },
    load: async (filters) => fromPage(await driverModel.findPage({ ...filters, ...PAGE })),
    async summary() {
      const stats = await driverModel.getStats();
      return [
        ['total', stats.total],
        ['active', stats.active],
        ['inactive', stats.inactive],
        ['expiring_permits', stats.expiring_permits],
        ['expired_permits', stats.expired_permits],
      ];
    },
    columns: () => [
      col('name', 1.5, 'text', (row) => row.full_name ?? join(row.first_name, row.last_name)),
      col('phone', 1.1, 'mono', (row) => row.phone),
      col('permit_number', 1.1, 'mono', (row) => row.permit_number),
      col('permit_category', 0.6, 'text', (row) => row.permit_category),
      col('permit_expiry', 0.9, 'date', (row) => row.permit_expiry),
      col('permit_status', 0.9, 'text', (row, L) => pick(L.values.permitStatus, row.permit_status)),
      // Statut réel (un permis échu met le chauffeur hors service), et son motif.
      col('status', 0.7, 'text', (row, L) => pick(L.values.driverStatus, row.status)),
      col('reason', 1.2, 'text', (row, L) => pick(L.values.statusReason, row.status_reason)),
      col('vehicle', 0.9, 'mono', (row) => row.vehicle?.plate_number ?? null),
      col('missions', 0.6, 'number', (row) => row.missions_count),
    ],
  },

  fuel: {
    // Mêmes filtres que l'export CSV historique (période, véhicule, station, suspectes).
    schema: fuelValidation.exportQuery,
    filterValues: { suspicious: 'boolean' },
    async load({ suspicious = false, ...filters }) {
      const rows = await fuelModel.exportRows(filters, { suspiciousOnly: suspicious });
      return { rows, total: rows.length };
    },
    async summary({ suspicious, ...filters }, user) {
      const stats = await fuelModel.getStats(filters);
      const lines = [
        ['count', stats.count],
        ['total_liters', stats.total_liters],
        ['total_amount', stats.total_amount],
        ['cost_per_liter_avg', stats.cost_per_liter_avg],
      ];
      // Les anomalies (détection de fraude) : responsables seulement, comme l'écran.
      if (hasPermission(user, 'fuel:anomalies')) lines.push(['anomalies_count', stats.anomalies_count]);
      return lines;
    },
    columns: (user) => [
      col('date', 0.8, 'date', (row) => row.transaction_date),
      col('vehicle', 1, 'mono', (row) => row.vehicle?.plate_number ?? null),
      col('quantity', 0.8, 'number', (row) => row.quantity_liters),
      col('amount', 1, 'number', (row) => row.amount),
      col('cost_per_liter', 0.9, 'number', (row) => row.cost_per_liter),
      col('mileage', 0.9, 'number', (row) => row.mileage),
      col('distance', 0.8, 'number', (row) => row.distance_km),
      col('consumption', 0.9, 'number', (row) => row.consumption_l_per_100km),
      col('station', 1, 'text', (row) => row.station),
      col('recorded_by', 1, 'text', (row) => row.recorded_by),
      ...(hasPermission(user, 'fuel:anomalies')
        ? [col('anomalies', 1.2, 'text', (row, L) => (row.anomalies ?? []).map((anomaly) => pick(L.values.anomaly, anomaly.code)).join(', ') || null)]
        : []),
    ],
  },
};

module.exports = { SOURCES };
