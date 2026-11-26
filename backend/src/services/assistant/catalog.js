// Catalogue des fonctions métier de l'assistant. Chaque fonction :
// - exige la ou les permissions de ses routes (le modèle ne reçoit que les fonctions permises ; la route
//   vérifie de nouveau) ;
// - n'appelle que des routes GET existantes (lecture seule, mêmes chiffres que l'écran) ;
// - valide ses paramètres avec Joi (entités = jetons connus de la conversation, énumérations, bornes) ;
// - projette la réponse en liste blanche (projection.js) : Gemini ne voit que jetons et statuts ;
// - cite ses sources (écran à ouvrir, filtres compris).

const Joi = require('joi');
const { hasPermission } = require('../../config/permissions');
const { BOOKING_STATUSES } = require('../../constants/bookings');
const { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_STATUSES, CONTAINER_CATEGORIES, MOVEMENT_TYPES } = require('../../constants/containers');
const { FILE_STATUSES, INVOICE_KINDS, INVOICE_STATUSES } = require('../../constants/billing');
const { REFUSAL_REASONS, ASSISTANT } = require('../../constants/assistant');
const { project } = require('./projection');
const { PERIODS, resolvePeriod } = require('./periods');
const { ToolError } = require('./internalApi');

// ─── Paramètres ───

// Le modèle oublie parfois les crochets (« CLIENT_1 ») : le jeton est rétabli avant le contrôle.
const tokenOf = (kind) =>
  Joi.string()
    .trim()
    .replace(new RegExp(`^${kind}_(\\d+)$`), `[${kind}_$1]`)
    .pattern(new RegExp(`^\\[${kind}_\\d+\\]$`))
    .messages({ 'string.pattern.base': `Référence ${kind} attendue.` });
const day = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);

const tokenParam = (kind, description) => ({ type: 'string', description: `${description} Jeton [${kind}_n] de la question, jamais un nom.` });
const enumParam = (values, description) => ({ type: 'string', enum: [...values], description });

// ─── Projections (listes blanches) ───

const CLIENT_OF = (id, label) => ({ entity: 'CLIENT', id, label });
const BOOKING_OF = (id, label) => ({ entity: 'BOOKING', id, label });
const CONTAINER_OF = (id, label) => ({ entity: 'CONTENEUR', id, label });
const FILE_OF = (id, label) => ({ entity: 'DOSSIER', id, label });
// Période et période précédente : le modèle ne voit que des jetons, il ne peut pas les comparer ; le sens de
// l'évolution est donc calculé ici (hausse, baisse, stable).
const pair = (kind) => ({ current: kind, previous: kind, evolution: 'clear' });

function withTrends(value) {
  if (Array.isArray(value)) return value.map(withTrends);
  if (value === null || typeof value !== 'object') return value;
  const out = {};
  for (const [key, inner] of Object.entries(value)) out[key] = withTrends(inner);
  if (typeof value.current === 'number' && typeof value.previous === 'number') {
    out.evolution = value.current > value.previous ? 'hausse' : value.current < value.previous ? 'baisse' : 'stable';
  }
  return out;
}

const OVERVIEW = {
  period: { date_from: 'D', date_to: 'D', days: 'N' },
  previous_period: { date_from: 'D', date_to: 'D', days: 'N' },
  unavailable: { list: 'clear' },
  bookings: {
    total: 'N',
    actifs: 'N',
    par_statut: { map: 'N' },
    conteneurs_restants: 'N',
    conteneurs_en_retard: 'N',
    crees: pair('N'),
    clotures: pair('N'),
  },
  containers: {
    total: 'N',
    par_statut: { map: 'N' },
    sur_parc: { total: 'N', par_type: { map: { map: 'N' } }, sejour_moyen_jours: 'X', sejour_max_jours: 'N' },
    plus_anciens: {
      list: {
        container: CONTAINER_OF('id', 'container_number'),
        type: 'clear',
        state: 'clear',
        client: CLIENT_OF('client_id', 'client_name'),
        booking: BOOKING_OF('booking_id', 'booking_number'),
        first_in: 'H',
        days_on_yard: 'N',
      },
    },
  },
  movements: {
    entrees: pair('N'),
    sorties: pair('N'),
    annulations: pair('N'),
    sejour_sorties: { count: 'N', moyenne_jours: 'X', mediane_jours: 'X' },
  },
  clients: {
    total: 'N',
    actifs: pair('N'),
    top: {
      list: {
        client: CLIENT_OF('id', 'name'),
        type: 'clear',
        entrees: 'N',
        sorties: 'N',
        sur_parc: 'N',
        bookings_actifs: 'N',
        bookings_retard: 'N',
      },
    },
  },
  facturation: {
    reste_a_encaisser: 'M',
    a_rembourser: 'M',
    dossiers_factures: 'N',
    specimens: 'N',
    facture: pair('M'),
    recu: pair('M'),
    debiteurs: { count: 'N', items: { list: { client: CLIENT_OF('client_id', 'name'), balance: 'M', files: 'N' } } },
  },
};

// Lignes d'alerte : la forme dépend de la famille de l'alerte.
const ALERT_ITEMS = {
  booking: {
    booking: BOOKING_OF('id', 'booking_number'),
    client: CLIENT_OF('client_id', 'client_name'),
    end_date: 'D',
    remaining: 'N',
    days_late: 'N',
    days_left: 'N',
    planned_quantity: 'N',
    attached: 'N',
  },
  container: {
    container: CONTAINER_OF('id', 'container_number'),
    type: 'clear',
    state: 'clear',
    client: CLIENT_OF('client_id', 'client_name'),
    booking: BOOKING_OF('booking_id', 'booking_number'),
    exited_at: 'H',
    days_since_exit: 'N',
  },
  file: {
    file: FILE_OF('file_id', 'number'),
    client: CLIENT_OF('client_id', 'client_name'),
    balance: 'M',
    amount: 'M',
    missing_count: 'N',
    oldest_invoice_on: 'D',
    since: 'D',
    days_overdue: 'N',
    days_waiting: 'N',
    days_held: 'N',
    third_party: { entity: 'TIERS', id: 'third_party_id', label: 'third_party_name' },
  },
};
const ALERT_FAMILY = {
  bookings_en_retard: 'booking',
  bookings_echeance_proche: 'booking',
  bookings_sans_echeance: 'booking',
  bookings_surcharges: 'booking',
  sorties_a_finaliser: 'container',
  conteneurs_sans_client: 'container',
  factures_impayees: 'file',
  pieces_manquantes: 'file',
  cautions_a_recuperer: 'file',
};

const ACTIVITY = {
  derniers_mouvements: {
    list: {
      container: CONTAINER_OF('container_id', 'container_number'),
      movement_type: 'clear',
      movement_datetime: 'H',
      cancelled_at: 'H',
      client: CLIENT_OF('client_id', 'client_name'),
    },
  },
  derniers_bookings: {
    list: { booking: BOOKING_OF('id', 'booking_number'), client: CLIENT_OF('client_id', 'client_name'), shipping_company: 'clear', created_at: 'H' },
  },
};

const BOOKING_ROW = {
  booking: BOOKING_OF('id', 'booking_number'),
  client: CLIENT_OF('client_id', 'client_name'),
  shipping_company: 'clear',
  status: 'clear',
  start_date: 'D',
  end_date: 'D',
  planned_quantity: 'N',
  attached_count: 'N',
  days_past_end: 'N',
};

const BOOKING_STATS = {
  booking: {
    booking: BOOKING_OF('id', 'booking_number'),
    client: CLIENT_OF('client.id', 'client.name'),
    shipping_company: 'clear',
    status: 'clear',
    start_date: 'D',
    end_date: 'D',
    planned_quantity: 'N',
    days_past_end: 'N',
    days_late: 'N',
  },
  details: { list: { type: 'clear', qte_bk: 'N', qte_enl: 'N', solde: 'N', pct: 'PCT' } },
  total: { qte_bk: 'N', attached: 'N', qte_enl: 'N', solde: 'N', pct: 'PCT' },
  alerts: { map: 'clear' },
};

const CONTAINER_ROW = {
  container: CONTAINER_OF('id', 'container_number'),
  type: 'clear',
  state: 'clear',
  category: 'clear',
  status: 'clear',
  last_movement_type: 'clear',
  booking: BOOKING_OF('booking_id', 'booking_number'),
  client: CLIENT_OF('effective_client_id', 'effective_client_name'),
  arrival_datetime: 'H',
  departure_datetime: 'H',
  last_movement_at: 'H',
};

const CONTAINER_DETAIL = {
  container: CONTAINER_OF('id', 'container_number'),
  type: 'clear',
  state: 'clear',
  category: 'clear',
  status: 'clear',
  is_processed: 'clear',
  last_movement_type: 'clear',
  booking: { booking: BOOKING_OF('id', 'booking_number'), shipping_company: 'clear', status: 'clear', end_date: 'D' },
  client: CLIENT_OF('effective_client_id', 'effective_client_name'),
  consignee: CLIENT_OF('consignee.id', 'consignee.name'),
  movements: {
    list: {
      movement_type: 'clear',
      movement_datetime: 'H',
      cancelled_at: 'H',
      vehicle: { entity: 'VEHICULE', id: 'vehicle_id', label: 'vehicle_plate' },
      driver: { entity: 'CHAUFFEUR', id: 'driver_id', label: 'driver_name' },
    },
  },
  dwell: { started_at: 'H', ended_at: 'H', state: 'clear', days: 'X' },
  exit_documents: { list: { document: { entity: 'BON', id: 'none', label: 'number' }, issued_at: 'H', cancelled_at: 'H' } },
};

const PAYMENT = { status: 'clear', invoiced: 'M', paid: 'M', balance: 'M', to_refund: 'M', provisions: 'M', settlements: 'M', refunds: 'M' };

const FILE_ROW = {
  file: FILE_OF('id', 'number'),
  client: CLIENT_OF('client_id', 'client_name'),
  booking: BOOKING_OF('booking_id', 'booking_number'),
  status: 'clear',
  opened_on: 'D',
  actual_total: 'M',
  pending_count: 'N',
  payment: PAYMENT,
};

const FILE_DETAIL = {
  file: FILE_OF('id', 'number'),
  status: 'clear',
  opened_on: 'D',
  client: CLIENT_OF('client.id', 'client.name'),
  booking: BOOKING_OF('booking.id', 'booking.booking_number'),
  containers: { list: { container: CONTAINER_OF('id', 'container_number'), status: 'clear' } },
  payment: PAYMENT,
  summary: {
    lines_count: 'N',
    estimated: { map: 'M' },
    actual: { map: 'M' },
    variance: 'M',
    pending: { count: 'N', estimated: 'M' },
    totals: { map: 'M' },
  },
  invoices: {
    list: { invoice: { entity: 'FACTURE', id: 'id', label: 'number' }, kind: 'clear', status: 'clear', is_specimen: 'clear', issued_on: 'D', net_to_pay: 'M' },
  },
};

const INVOICE_ROW = {
  invoice: { entity: 'FACTURE', id: 'id', label: 'number' },
  kind: 'clear',
  status: 'clear',
  is_specimen: 'clear',
  issued_on: 'D',
  gross_total: 'M',
  net_to_pay: 'M',
  file: FILE_OF('file_id', 'file_number'),
  client: CLIENT_OF('client_id', 'client_name'),
};

const INVOICE_DETAIL = {
  invoice: { entity: 'FACTURE', id: 'id', label: 'number' },
  kind: 'clear',
  status: 'clear',
  is_specimen: 'clear',
  issued_on: 'D',
  cancelled_at: 'H',
  vat_rate: 'PCT',
  prestations_ht: 'M',
  vat_amount: 'M',
  prestations_ttc: 'M',
  debours: 'M',
  cautions: 'M',
  gross_total: 'M',
  provisions: 'M',
  net_to_pay: 'M',
  client: CLIENT_OF('client_id', 'snapshot.client.name'),
  file: { file: FILE_OF('id', 'number'), status: 'clear', payment: PAYMENT },
};

const DRIVER_ROW = {
  driver: { entity: 'CHAUFFEUR', id: 'id', label: 'full_name' },
  status: 'clear',
  permit_category: 'clear',
  permit_expiry: 'D',
  permit_days_left: 'N',
  vehicle: { entity: 'VEHICULE', id: 'vehicle.id', label: 'vehicle.plate_number' },
};

// ─── Sources ───

function href(path, query = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null) params.set(key, String(value));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

// ─── Fonctions ───

const DATA_TOOLS = [
  {
    name: 'resume_activite',
    permissions: ['dashboard:read'],
    description:
      "Chiffres du tableau de bord sur une période : bookings (par statut, créés, clôturés), conteneurs (sur le parc, plus anciens), mouvements IN/OUT (avec la période précédente de même durée pour comparer), clients actifs et plus actifs, facturation (facturé, reçu, reste à encaisser, débiteurs). Seule source de chiffres par période. Par défaut : 30 derniers jours.",
    parameters: {
      type: 'object',
      properties: {
        periode: enumParam(PERIODS, 'Période nommée.'),
        date_debut: { type: 'string', description: 'Journée AAAA-MM-JJ, seulement si la question donne une date précise.' },
        date_fin: { type: 'string', description: 'Journée AAAA-MM-JJ, seulement si la question donne une date précise.' },
      },
    },
    schema: Joi.object({ periode: Joi.string().valid(...PERIODS), date_debut: day, date_fin: day }),
    async run({ args, call, tm, today }) {
      const period = resolvePeriod(args, today);
      const data = await call('/dashboard/operations', period);
      // Écran : période personnalisée (?periode=perso&du=…&au=…), sinon sa période par défaut.
      const screen = period.date_from && period.date_to ? { periode: 'perso', du: period.date_from, au: period.date_to } : {};
      return { result: project(withTrends(data), OVERVIEW, tm), sources: [{ key: 'dashboard', href: href('/dashboard', screen) }] };
    },
  },
  {
    name: 'alertes',
    permissions: ['dashboard:read'],
    description:
      "Alertes ouvertes aujourd'hui (anomalies) : bookings en retard ou à échéance proche, sans échéance, surchargés ; sorties à finaliser ; conteneurs sans client ; factures impayées, pièces manquantes, cautions à récupérer. Chaque alerte : clé, gravité, nombre, premières lignes.",
    parameters: { type: 'object', properties: {} },
    schema: Joi.object({}),
    async run({ call, tm }) {
      const data = await call('/dashboard/operations/alerts');
      const alerts = (data.alerts || []).map((alert) => ({
        key: alert.key,
        severity: alert.severity,
        count: tm.value('N', alert.count),
        ...(alert.days != null && { days: tm.value('N', alert.days) }),
        items: project({ items: alert.items }, { items: { list: ALERT_ITEMS[ALERT_FAMILY[alert.key]] || {} } }, tm).items,
      }));
      return {
        result: { as_of: tm.value('D', data.as_of), total: tm.value('N', data.total), alerts, unavailable: data.unavailable || [] },
        sources: [{ key: 'dashboard', href: '/dashboard' }],
      };
    },
  },
  {
    name: 'activite_recente',
    permissions: ['dashboard:read'],
    description: 'Derniers mouvements de conteneurs (IN/OUT, annulés) et derniers bookings créés.',
    parameters: { type: 'object', properties: {} },
    schema: Joi.object({}),
    async run({ call, tm }) {
      const data = await call('/dashboard/operations/activity');
      return { result: project(data, ACTIVITY, tm), sources: [{ key: 'dashboard', href: '/dashboard' }] };
    },
  },
  {
    name: 'bookings',
    permissions: ['bookings:read'],
    description:
      "Bookings filtrés par statut (en_attente, en_cours, retard, cloture), client ou compagnie maritime : nombre total correspondant et 10 premiers bookings. Sans filtre : répartition de tous les bookings par statut. Aucun filtre de date n'existe.",
    parameters: {
      type: 'object',
      properties: {
        statut: enumParam(BOOKING_STATUSES, 'Statut du booking.'),
        client: tokenParam('CLIENT', 'Client du booking.'),
        compagnie: { type: 'string', description: 'Compagnie maritime (ex. MSC, CMA CGM), telle que dans la question.' },
      },
    },
    schema: Joi.object({ statut: Joi.string().valid(...BOOKING_STATUSES), client: tokenOf('CLIENT'), compagnie: Joi.string().trim().min(1).max(60) }),
    async run({ args, call, tm }) {
      const clientId = args.client ? tm.idOf(args.client, 'CLIENT') : undefined;
      if (args.client && clientId === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const query = { status: args.statut, client_id: clientId, shipping_company: args.compagnie };
      const filtered = Object.values(query).some((value) => value !== undefined);
      const list = await call('/bookings', { ...query, limit: ASSISTANT.LIST_MAX });
      const result = {
        total: tm.value('N', list.pagination?.total),
        bookings: project({ rows: list.bookings }, { rows: { list: BOOKING_ROW } }, tm).rows,
      };
      if (!filtered) {
        const stats = await call('/bookings/stats');
        result.stats = project(stats, { total: 'N', by_status: { map: 'N' }, remaining_containers: 'N', late_containers: 'N' }, tm);
      }
      return { result, sources: [{ key: 'bookings', href: href('/bookings', query) }] };
    },
  },
  {
    name: 'booking',
    permissions: ['bookings:read'],
    description: "Situation d'un booking : statut, dates, quantités prévues, enlevées et restantes (par type et au total), taux d'enlèvement, alertes.",
    parameters: { type: 'object', properties: { booking: tokenParam('BOOKING', 'Booking.') }, required: ['booking'] },
    schema: Joi.object({ booking: tokenOf('BOOKING').required() }),
    async run({ args, call, tm }) {
      const id = tm.idOf(args.booking, 'BOOKING');
      if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const data = await call(`/bookings/${id}/stats`);
      return { result: project(data, BOOKING_STATS, tm), sources: [{ key: 'booking', href: `/bookings/${id}` }] };
    },
  },
  {
    name: 'conteneurs',
    permissions: ['containers:read'],
    description:
      "Conteneurs filtrés par statut (en_attente = sur le parc à traiter, en_cours = sorti non traité, traite), état (PLEIN, VIDE), type, catégorie, dernier mouvement (IN = sur le parc, OUT = sorti), client ou booking : nombre correspondant et 10 premiers. Sans filtre : répartition de tous les conteneurs. Aucun filtre de date n'existe.",
    parameters: {
      type: 'object',
      properties: {
        statut: enumParam(CONTAINER_STATUSES, 'Statut du cycle de vie.'),
        etat: enumParam(CONTAINER_STATES, 'Plein ou vide.'),
        type: enumParam(CONTAINER_TYPES, 'Type de conteneur.'),
        categorie: enumParam(CONTAINER_CATEGORIES, 'Catégorie.'),
        mouvement: enumParam(MOVEMENT_TYPES, 'Dernier mouvement.'),
        client: tokenParam('CLIENT', 'Client (le sien, sinon celui du booking).'),
        booking: tokenParam('BOOKING', 'Booking de rattachement.'),
      },
    },
    schema: Joi.object({
      statut: Joi.string().valid(...CONTAINER_STATUSES),
      etat: Joi.string().valid(...CONTAINER_STATES),
      type: Joi.string().valid(...CONTAINER_TYPES),
      categorie: Joi.string().valid(...CONTAINER_CATEGORIES),
      mouvement: Joi.string().valid(...MOVEMENT_TYPES),
      client: tokenOf('CLIENT'),
      booking: tokenOf('BOOKING'),
    }),
    async run({ args, call, tm }) {
      const clientId = args.client ? tm.idOf(args.client, 'CLIENT') : undefined;
      const bookingId = args.booking ? tm.idOf(args.booking, 'BOOKING') : undefined;
      if ((args.client && clientId === undefined) || (args.booking && bookingId === undefined)) {
        return { result: { erreur: 'reference_inconnue' }, sources: [] };
      }
      const query = { status: args.statut, state: args.etat, type: args.type, category: args.categorie, movement: args.mouvement, client_id: clientId, booking_id: bookingId };
      const filtered = Object.values(query).some((value) => value !== undefined);
      const list = await call('/containers', { ...query, limit: ASSISTANT.LIST_MAX });
      const rows = (list.containers || []).map((row) => ({
        ...row,
        effective_client_id: row.client_id ?? row.booking_client_id,
        effective_client_name: row.client_name ?? row.booking_client_name,
      }));
      const result = { total: tm.value('N', list.pagination?.total), containers: project({ rows }, { rows: { list: CONTAINER_ROW } }, tm).rows };
      if (!filtered) {
        const stats = await call('/containers/stats');
        result.stats = project(stats, { total: 'N', by_state: { map: 'N' }, by_status: { map: 'N' }, by_movement: { map: 'N' }, pending: 'N' }, tm);
      }
      return { result, sources: [{ key: 'containers', href: href('/containers', query) }] };
    },
  },
  {
    name: 'conteneur',
    permissions: ['containers:read'],
    description: "Fiche d'un conteneur : statut, booking, client, mouvements (entrées, sorties, annulations), séjour sur le parc, bons de sortie.",
    parameters: { type: 'object', properties: { conteneur: tokenParam('CONTENEUR', 'Conteneur.') }, required: ['conteneur'] },
    schema: Joi.object({ conteneur: tokenOf('CONTENEUR').required() }),
    async run({ args, call, tm }) {
      const id = tm.idOf(args.conteneur, 'CONTENEUR');
      if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const [data, exitDocuments] = await Promise.all([call(`/containers/${id}`), call(`/containers/${id}/exit-documents`)]);
      const enriched = {
        ...data,
        effective_client_id: data.client?.id ?? data.booking?.client_id,
        effective_client_name: data.client?.name ?? data.booking?.client_name,
        dwell: data.dwell && { ...data.dwell, days: data.dwell.minutes == null ? null : Math.round((data.dwell.minutes / 1440) * 10) / 10 },
        exit_documents: exitDocuments,
      };
      return { result: project(enriched, CONTAINER_DETAIL, tm), sources: [{ key: 'container', href: `/containers/${id}` }] };
    },
  },
  {
    name: 'clients',
    permissions: ['clients:read'],
    description:
      "Sans client : nombre de clients par catégorie (intermediaire, imp_exp, hinterland, particulier). Avec un client : sa catégorie, son pays et son nombre de bookings. Les coordonnées (téléphone, e-mail, adresse, NIU) ne sont jamais transmises : renvoyer vers la fiche du client. Pour ce qu'un client doit, utiliser « dossiers ».",
    parameters: { type: 'object', properties: { client: tokenParam('CLIENT', 'Client.') } },
    schema: Joi.object({ client: tokenOf('CLIENT') }),
    async run({ args, call, tm }) {
      if (!args.client) {
        const stats = await call('/clients/stats');
        return { result: project(stats, { total: 'N', by_type: { map: 'N' } }, tm), sources: [{ key: 'clients', href: '/clients' }] };
      }
      const id = tm.idOf(args.client, 'CLIENT');
      if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const data = await call(`/clients/${id}`);
      const spec = { client: CLIENT_OF('id', 'name'), type: 'clear', country: 'clear', bookings_count: 'N' };
      return { result: project(data, spec, tm), sources: [{ key: 'client', href: `/clients/${id}` }] };
    },
  },
  {
    name: 'dossiers',
    permissions: ['billing:read'],
    description:
      "Dossiers de facturation (DEB). Avec un dossier : prévu, réel, écart, totaux, factures et situation de paiement. Sinon, filtrés par client ou statut (ouvert, facture, annule) : nombre, répartition par statut, reste à encaisser et à rembourser sous ces filtres, 10 premiers dossiers. Sert à répondre à « que doit tel client ».",
    parameters: {
      type: 'object',
      properties: {
        dossier: tokenParam('DOSSIER', 'Dossier.'),
        client: tokenParam('CLIENT', 'Client des dossiers.'),
        statut: enumParam(FILE_STATUSES, 'Statut du dossier.'),
      },
    },
    schema: Joi.object({ dossier: tokenOf('DOSSIER'), client: tokenOf('CLIENT'), statut: Joi.string().valid(...FILE_STATUSES) }),
    async run({ args, call, tm }) {
      if (args.dossier) {
        const id = tm.idOf(args.dossier, 'DOSSIER');
        if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
        const data = await call(`/billing-files/${id}`);
        return { result: project(data, FILE_DETAIL, tm), sources: [{ key: 'billing_file', href: `/facturation/dossiers/${id}` }] };
      }
      const clientId = args.client ? tm.idOf(args.client, 'CLIENT') : undefined;
      if (args.client && clientId === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const query = { status: args.statut, client_id: clientId };
      const data = await call('/billing-files', { ...query, limit: ASSISTANT.LIST_MAX });
      const result = {
        total: tm.value('N', data.pagination?.total),
        counts: project(data.counts, { map: 'N' }, tm),
        balances: project(data.balances, { to_collect: 'M', to_refund: 'M' }, tm),
        billing_files: project({ rows: data.billing_files }, { rows: { list: FILE_ROW } }, tm).rows,
      };
      return { result, sources: [{ key: 'billing_files', href: href('/facturation/dossiers', query) }] };
    },
  },
  {
    name: 'factures',
    permissions: ['invoices:read'],
    description:
      "Factures (FAC, ou spécimens SPC avant le démarrage). Avec une facture : montants (HT, TVA, TTC, débours, cautions, provisions, net à payer), taux de TVA, dossier et paiement. Sinon, filtrées par client, statut (emise, annulee), sorte (principale, complement_debours) ou spécimen : nombre, répartition, 10 premières. Aucun filtre de date.",
    parameters: {
      type: 'object',
      properties: {
        facture: tokenParam('FACTURE', 'Facture.'),
        client: tokenParam('CLIENT', 'Client facturé.'),
        statut: enumParam(INVOICE_STATUSES, 'Statut.'),
        sorte: enumParam(INVOICE_KINDS, 'Sorte de facture.'),
        specimen: { type: 'boolean', description: 'true : spécimens seulement ; false : vraies factures seulement.' },
      },
    },
    schema: Joi.object({
      facture: tokenOf('FACTURE'),
      client: tokenOf('CLIENT'),
      statut: Joi.string().valid(...INVOICE_STATUSES),
      sorte: Joi.string().valid(...INVOICE_KINDS),
      specimen: Joi.boolean(),
    }),
    async run({ args, call, tm }) {
      if (args.facture) {
        const id = tm.idOf(args.facture, 'FACTURE');
        if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
        const data = await call(`/invoices/${id}`);
        const vatRate = data.vat_base_rate_bp == null ? null : Math.round((data.vat_base_rate_bp / 100) * (1 + (data.vat_additional_pct || 0) / 100) * 100) / 100;
        return { result: project({ ...data, vat_rate: vatRate }, INVOICE_DETAIL, tm), sources: [{ key: 'invoice', href: `/facturation/factures/${id}` }] };
      }
      const clientId = args.client ? tm.idOf(args.client, 'CLIENT') : undefined;
      if (args.client && clientId === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
      const query = { status: args.statut, kind: args.sorte, specimen: args.specimen === undefined ? undefined : String(args.specimen), client_id: clientId };
      const data = await call('/invoices', { ...query, limit: ASSISTANT.LIST_MAX });
      const result = {
        total: tm.value('N', data.pagination?.total),
        counts: project(data.counts, { map: 'N' }, tm),
        invoices: project({ rows: data.invoices }, { rows: { list: INVOICE_ROW } }, tm).rows,
      };
      return { result, sources: [{ key: 'invoices', href: href('/facturation/factures', query) }] };
    },
  },
  {
    name: 'flotte',
    permissions: ['vehicles:read', 'drivers:read'],
    description:
      "Véhicules et chauffeurs. vue=resume : véhicules par statut (disponible, en_mission, maintenance) et type, chauffeurs actifs ou non, permis expirés ou proches de l'expiration. vue=permis_bientot_expires (avec jours, 30 par défaut) ou permis_expires : chauffeurs concernés. vue=missions_vehicule (avec vehicule) : missions du véhicule.",
    parameters: {
      type: 'object',
      properties: {
        vue: enumParam(['resume', 'permis_bientot_expires', 'permis_expires', 'missions_vehicule'], 'Ce qui est demandé.'),
        jours: { type: 'integer', description: 'Horizon en jours pour les permis (1 à 365), seulement si la question le donne.' },
        vehicule: tokenParam('VEHICULE', 'Véhicule (immatriculation).'),
      },
      required: ['vue'],
    },
    schema: Joi.object({
      vue: Joi.string().valid('resume', 'permis_bientot_expires', 'permis_expires', 'missions_vehicule').required(),
      jours: Joi.number().integer().min(1).max(365),
      vehicule: tokenOf('VEHICULE').when('vue', { is: 'missions_vehicule', then: Joi.required() }),
    }),
    async run({ args, call, tm }) {
      if (args.vue === 'resume') {
        const [vehicles, drivers] = await Promise.all([call('/vehicles/stats'), call('/drivers/stats')]);
        const vehicleSpec = {
          total: 'N',
          by_type: { map: 'N' },
          by_status: { map: 'N' },
          with_driver: 'N',
          without_driver: 'N',
          top_vehicles: { list: { vehicle: { entity: 'VEHICULE', id: 'id', label: 'plate_number' }, type: 'clear', status: 'clear', missions_count: 'N', last_mission_at: 'H' } },
        };
        const driverSpec = {
          total: 'N',
          active: 'N',
          inactive: 'N',
          by_reason: { map: 'N' },
          expired_permits: 'N',
          expiring_permits: 'N',
          without_permit: 'N',
          with_vehicle: 'N',
          without_vehicle: 'N',
          by_category: { map: 'N' },
          expiring_days: 'N',
        };
        return {
          result: { vehicles: project(vehicles, vehicleSpec, tm), drivers: project(drivers, driverSpec, tm) },
          sources: [{ key: 'vehicles', href: '/vehicles' }, { key: 'drivers', href: '/drivers' }],
        };
      }
      if (args.vue === 'missions_vehicule') {
        const id = tm.idOf(args.vehicule, 'VEHICULE');
        if (id === undefined) return { result: { erreur: 'reference_inconnue' }, sources: [] };
        const data = await call(`/vehicles/${id}/missions`, { limit: ASSISTANT.LIST_MAX });
        const missionSpec = {
          status: 'clear',
          started_at: 'H',
          ended_at: 'H',
          cancelled_at: 'H',
          container: CONTAINER_OF('container.id', 'container.container_number'),
          booking: BOOKING_OF('booking.id', 'booking.booking_number'),
          client: CLIENT_OF('client.id', 'client.name'),
          driver: { entity: 'CHAUFFEUR', id: 'driver.id', label: 'driver.full_name' },
        };
        return {
          result: { total: tm.value('N', data.pagination?.total), missions: project({ rows: data.missions }, { rows: { list: missionSpec } }, tm).rows },
          sources: [{ key: 'vehicle', href: `/vehicles/${id}` }],
        };
      }
      const expiring = args.vue === 'permis_bientot_expires';
      const data = expiring ? await call('/drivers/expiring-permits', { days: args.jours }) : await call('/drivers/expired-permits');
      return {
        result: project(data, { count: 'N', days: 'N', drivers: { list: DRIVER_ROW } }, tm),
        sources: [{ key: 'drivers', href: '/drivers' }],
      };
    },
  },
  {
    name: 'parametres_facturation',
    permissions: ['settings:read'],
    description:
      "Paramètres de facturation en vigueur : taux de TVA effectif et date d'effet, prochain changement prévu, date de démarrage de la facturation réelle (avant : spécimens), identité légale de la société (forme, ville, encore d'exemple ou non), seuils d'alerte.",
    parameters: { type: 'object', properties: {} },
    schema: Joi.object({}),
    async run({ call, tm }) {
      const data = await call('/settings');
      const spec = {
        today: 'D',
        vat: { effective_rate: 'PCT', effective_from: 'D', upcoming: { effective_from: 'D' } },
        billing_start_date: { date: { from: 'value.date', rule: 'D' }, started: 'clear', effective_from: 'D' },
        legal_identity: {
          company: { entity: 'SOCIETE', id: 'none', label: 'value.company_name' },
          legal_form: { from: 'value.legal_form', rule: 'clear' },
          city: { from: 'value.city', rule: 'clear' },
          is_example: { from: 'value.is_example', rule: 'clear' },
          effective_from: 'D',
        },
        alert_thresholds: { value: { map: 'N' }, effective_from: 'D' },
      };
      return { result: project(data, spec, tm), sources: [{ key: 'settings', href: '/facturation/parametres' }] };
    },
  },
  {
    name: 'utilisateurs',
    permissions: ['users:read'],
    description: "Nombres de comptes : total, actifs, inactifs, avec mot de passe temporaire, avec délégation d'import, par rôle. Jamais de nom ni d'e-mail.",
    parameters: { type: 'object', properties: {} },
    schema: Joi.object({}),
    async run({ call, tm }) {
      const data = await call('/users/stats');
      const spec = { total: 'N', active: 'N', inactive: 'N', temporary_password: 'N', import_delegated: 'N', by_role: { map: 'N' } };
      return { result: project(data, spec, tm), sources: [{ key: 'users', href: '/admin/users' }] };
    },
  },
];

// Fonctions de conduite : la seule façon de répondre (le modèle est obligé d'appeler une fonction).
const CONTROL_TOOLS = [
  {
    name: 'rediger_reponse',
    description:
      "Réponse finale à l'utilisateur, rédigée à partir des résultats des fonctions. Recopier les jetons tels quels ([CLIENT_1], [M1]…) : n'écrire aucun chiffre, aucun nom, aucune date en clair.",
    parameters: { type: 'object', properties: { texte: { type: 'string', description: 'Réponse courte et claire, avec les jetons.' } }, required: ['texte'] },
    schema: Joi.object({ texte: Joi.string().required() }),
  },
  {
    name: 'refuser',
    description:
      'Refus : hors_sujet (question sans rapport avec FORTRANS), ecriture (demande de créer, modifier, supprimer, envoyer), hors_perimetre (caisse, dépenses, ventes, journal d’audit, imports, exports, prévisions), non_disponible (aucune fonction ne fournit cette donnée), droit (fonction non accessible).',
    parameters: { type: 'object', properties: { motif: enumParam(REFUSAL_REASONS, 'Motif du refus.') }, required: ['motif'] },
    schema: Joi.object({ motif: Joi.string().valid(...REFUSAL_REASONS).required() }),
  },
  {
    name: 'demander_precision',
    description: 'Question de précision à poser quand la demande est ambiguë (période, client, booking…). Sans chiffre ni nom.',
    parameters: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
    schema: Joi.object({ question: Joi.string().required() }),
  },
];

const HELP_TOOL = {
  name: 'aide',
  description: "Ce que l'assistant peut faire pour cette personne (fonctions accessibles).",
  parameters: { type: 'object', properties: {} },
  schema: Joi.object({}),
};

const CONTROL_NAMES = CONTROL_TOOLS.map((tool) => tool.name);

/** Fonctions de données accessibles à ce compte (toutes leurs permissions). */
function dataToolsFor(user) {
  return DATA_TOOLS.filter((tool) => tool.permissions.every((permission) => hasPermission(user, permission)));
}

/** Déclarations envoyées au modèle : fonctions permises, aide et fonctions de conduite. */
function declarationsFor(user) {
  return [...dataToolsFor(user), HELP_TOOL, ...CONTROL_TOOLS].map(({ name, description, parameters }) => ({ name, description, parameters }));
}

/**
 * Exécute une fonction de données ou l'aide. Paramètres invalides, fonction inconnue ou non permise, refus
 * d'une route : un résultat d'erreur que le modèle reçoit (jamais une exception, sauf panne réelle).
 * @returns {Promise<{ result: object, sources: { key: string, href: string }[] }>}
 */
async function runTool(name, rawArgs, { user, call, tm, today }) {
  if (name === HELP_TOOL.name) {
    return { result: { fonctions: dataToolsFor(user).map((tool) => tool.name) }, sources: [] };
  }
  const tool = dataToolsFor(user).find((candidate) => candidate.name === name);
  if (!tool) {
    return { result: { erreur: DATA_TOOLS.some((candidate) => candidate.name === name) ? 'droit' : 'fonction_inconnue' }, sources: [] };
  }
  const { error, value } = tool.schema.validate(rawArgs ?? {}, { stripUnknown: true });
  if (error) return { result: { erreur: 'parametres_invalides', detail: error.details[0].message }, sources: [] };
  try {
    return await tool.run({ args: value, call, tm, today });
  } catch (err) {
    if (err instanceof ToolError && err.status === 403) return { result: { erreur: 'droit' }, sources: [] };
    if (err instanceof ToolError && err.status === 404) return { result: { erreur: 'introuvable' }, sources: [] };
    if (err instanceof ToolError && err.status === 400) return { result: { erreur: 'parametres_invalides' }, sources: [] };
    // Route en panne, délai dépassé, réseau ou anomalie du code : la question ne s'arrête pas. Le modèle apprend
    // que cette donnée manque (il refuse alors sans rien inventer) ; la cause est journalisée côté serveur.
    console.error('[assistant] fonction indisponible :', name, err?.message ?? String(err));
    return { result: { erreur: 'indisponible' }, sources: [] };
  }
}

module.exports = { DATA_TOOLS, CONTROL_TOOLS, CONTROL_NAMES, HELP_TOOL, dataToolsFor, declarationsFor, runTool };
