// Jeu de démonstration complet et cohérent, calculé en mémoire (aucun accès à la base) : clients,
// chauffeurs, flotte, bookings, conteneurs et leur cycle de vie (arrivées, sorties, retours,
// annulations), missions, bons de sortie et carburant.
//
// Les règles de l'application sont appliquées comme si chaque donnée avait été saisie dans
// l'interface : alternance IN / OUT, statut du conteneur (containerLifecycleModel), un véhicule et
// un chauffeur ne font qu'une mission à la fois, porteur limité aux 20 pieds, chauffeur en service
// au permis valide et adapté à la date de la sortie (driverEligibility), instantané du bon
// (containerExitService.buildSnapshot), numérotation sans trou, compteur kilométrique qui ne recule
// jamais (fuelModel). Les tests (__tests__/generateDemoData.test.js) vérifient chacune.
//
// Trois suites pseudo-aléatoires indépendantes : les clés (numéros, codes, immatriculations) ne
// dépendent pas de la date, pour que le seed retrouve et remplace ses propres lignes ; les
// attributs fixes (téléphones, marques…) non plus ; la simulation, elle, suit la date du jour.

const catalog = require('./catalog');
const { formatClientCode } = require('../../utils/clientCode');
const { toE164 } = require('../../utils/phone');
const { generateVerificationCode } = require('../../utils/shareToken');
const { permitFitsVehicle } = require('../../constants/drivers');
const { PORTEUR_CONTAINER_TYPES } = require('../../constants/vehicles');

const HOUR = 3600 * 1000;
const MINUTE = 60 * 1000;
const DAY = 24 * HOUR;
const DOUALA_OFFSET = HOUR; // UTC+1, sans heure d'été

// ─── Hasard reproductible ───────────────────────────────────────────────────────

function mulberry32(seed) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tools(seed) {
  const rng = mulberry32(seed);
  const int = (min, max) => min + Math.floor(rng() * (max - min + 1));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const chance = (p) => rng() < p;
  const between = (min, max) => min + rng() * (max - min);
  const weighted = (entries) => {
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = rng() * total;
    for (const [value, weight] of entries) {
      roll -= weight;
      if (roll < 0) return value;
    }
    return entries[entries.length - 1][0];
  };
  const digits = (count) => Array.from({ length: count }, () => int(0, 9)).join('');
  return { rng, int, pick, chance, between, weighted, digits };
}

// ─── Dates (Douala) ─────────────────────────────────────────────────────────────

const iso = (ms) => new Date(ms).toISOString();
const doualaDay = (ms) => new Date(ms + DOUALA_OFFSET).toISOString().slice(0, 10);
const doualaHour = (ms) => new Date(ms + DOUALA_OFFSET).getUTCHours() + new Date(ms + DOUALA_OFFSET).getUTCMinutes() / 60;
const dayMs = (day) => Date.parse(`${day}T00:00:00Z`) - DOUALA_OFFSET; // minuit à Douala
const addDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const at = (day, hours) => dayMs(day) + Math.round(hours * 60) * MINUTE;
const round2 = (value) => Math.round(value * 100) / 100;

/** Heures ouvrées du parc (6 h 30 – 17 h 30) : un départ hors horaires passe au lendemain matin. */
function workingTime(ms) {
  const hour = doualaHour(ms);
  if (hour < 6.5) return at(doualaDay(ms), 6.5);
  if (hour > 17.5) return at(addDays(doualaDay(ms), 1), 6.5);
  return ms;
}

// ─── Numéros ────────────────────────────────────────────────────────────────────

const ISO_LETTERS = (() => {
  const values = {};
  let value = 10;
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (value % 11 === 0) value += 1;
    values[letter] = value;
    value += 1;
  }
  return values;
})();

/** Clé de contrôle ISO 6346 des 10 premiers caractères d'un numéro de conteneur. */
function isoCheckDigit(first10) {
  const sum = [...first10].reduce((acc, char, index) => {
    const value = /\d/.test(char) ? Number(char) : ISO_LETTERS[char];
    return acc + value * 2 ** index;
  }, 0);
  return (sum % 11) % 10;
}

const ascii = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const slug = (text) =>
  ascii(text)
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '');

// ─── Clés (indépendantes de la date) ────────────────────────────────────────────

const N_TRACTORS = 16;
const N_PORTEURS = 8;
const N_BOOKINGS = 240;

const goodsByLabel = new Map([...catalog.EXPORT_GOODS, ...catalog.IMPORT_GOODS, ...catalog.PERSONAL_GOODS].map((g) => [g[0], g]));
const isExportGood = (label) => catalog.EXPORT_GOODS.some((g) => g[0] === label);

function normalizeReserved(reserved = {}) {
  const set = (values, fn = (v) => String(v).toUpperCase()) => new Set((values ?? []).map(fn));
  return {
    clientCodes: set(reserved.clientCodes),
    clientNames: set(reserved.clientNames, (v) => String(v).toLowerCase()),
    plates: set(reserved.plates),
    bookingNumbers: set(reserved.bookingNumbers),
    containerNumbers: set(reserved.containerNumbers),
    permitNumbers: set(reserved.permitNumbers),
  };
}

function bookingNumber(t, format) {
  switch (format) {
    case 'maersk':
      return `26${t.digits(7)}`;
    case 'msc':
      return `EBKG${t.digits(8)}`;
    case 'cma':
      return `DLA${t.digits(7)}`;
    case 'hapag':
      return `3${t.digits(7)}`;
    case 'cosco':
      return `63${t.digits(8)}`;
    case 'one':
      return `DLAF${t.digits(8)}`;
    case 'evergreen':
      return `0825${t.digits(8)}`;
    default:
      return `DLAC${t.digits(6)}`;
  }
}

function buildKeys(reservedInput) {
  const reserved = normalizeReserved(reservedInput);
  const t = tools(20261025);
  const taken = new Set();
  const fresh = (make, forbidden) => {
    for (;;) {
      const value = make();
      if (!taken.has(value) && !forbidden.has(value)) {
        taken.add(value);
        return value;
      }
    }
  };

  // Clients : code CLI000N suivant, sans reprendre un code ni un nom déjà utilisés.
  const clients = [];
  let number = 0;
  catalog.CLIENTS.forEach((entry, catalogIndex) => {
    if (reserved.clientNames.has(entry[0].toLowerCase())) return;
    let code;
    do {
      number += 1;
      code = formatClientCode(number);
    } while (reserved.clientCodes.has(code));
    clients.push({ code, name: entry[0], catalogIndex });
  });

  const drivers = catalog.DRIVERS.map(() => {
    const region = t.pick(catalog.PLATE_REGIONS);
    const issued = t.int(2008, 2021);
    return { permit_number: fresh(() => `${region}-${issued}-${t.digits(6)}`, reserved.permitNumbers), issued };
  });

  const letters = 'ABCDEFGHJKLMNPRSTVWXYZ';
  const plate = () => `${t.pick(catalog.PLATE_REGIONS)}${t.int(100, 999)}${t.pick([...letters])}${t.pick([...letters])}`;
  const vehicles = Array.from({ length: N_TRACTORS + N_PORTEURS }, (_, index) => {
    const type = index < N_TRACTORS ? 'TRACTEUR_SEMI' : 'PORTEUR';
    return {
      type,
      plate_number: fresh(plate, reserved.plates),
      trailer_plate_number: type === 'TRACTEUR_SEMI' ? fresh(() => `${t.pick(catalog.PLATE_REGIONS)}${t.int(1000, 9999)}SR`, reserved.plates) : null,
    };
  });

  // Bookings : client, flux, compagnie et quantité prévue.
  const typeOf = (c) => catalog.CLIENTS[c.catalogIndex][1];
  const goodsOf = (c) => catalog.CLIENT_GOODS[c.name] ?? [];
  const exporters = clients.filter((c) => typeOf(c) === 'imp_exp' && goodsOf(c).some(isExportGood));
  const importers = clients.filter((c) => typeOf(c) === 'imp_exp' && goodsOf(c).length && !goodsOf(c).some(isExportGood));
  const intermediaries = clients.filter((c) => typeOf(c) === 'intermediaire');
  const hinterland = clients.filter((c) => typeOf(c) === 'hinterland');
  const individuals = clients.filter((c) => typeOf(c) === 'particulier');
  const lines = catalog.SHIPPING_LINES.map(([name, weight]) => [name, weight]);

  const bookings = Array.from({ length: N_BOOKINGS }, () => {
    const roll = t.rng();
    let client;
    let consignee = null;
    let flow;
    if (roll < 0.36) {
      client = t.pick(exporters);
      flow = t.chance(0.58) ? 'empty' : 'export';
    } else if (roll < 0.58) {
      client = t.pick(importers);
      flow = 'import';
    } else if (roll < 0.79) {
      client = t.pick(intermediaries);
      const sub = t.rng();
      if (sub < 0.62) {
        flow = 'import';
        consignee = t.pick([...importers, ...importers, ...hinterland, ...individuals]);
      } else if (sub < 0.82) {
        flow = 'reposition';
      } else {
        flow = 'empty';
        consignee = t.pick(exporters);
      }
    } else if (roll < 0.92) {
      client = t.pick(hinterland);
      flow = 'hinterland';
    } else {
      client = t.pick(individuals);
      flow = 'personal';
    }
    const planned = {
      empty: t.int(2, 10),
      export: t.int(1, 6),
      import: t.int(1, consignee && typeOf(consignee) === 'particulier' ? 1 : 5),
      reposition: t.int(3, 12),
      hinterland: t.int(1, 4),
      personal: 1,
    }[flow];
    const line = t.weighted(lines);
    const [, , owners, format] = catalog.SHIPPING_LINES.find(([name]) => name === line);
    const containerPool = Array.from({ length: planned }, () =>
      fresh(() => {
        const first10 = `${t.pick(owners)}${t.digits(6)}`;
        return `${first10}${isoCheckDigit(first10)}`;
      }, reserved.containerNumbers)
    );
    return {
      booking_number: fresh(() => bookingNumber(t, format), reserved.bookingNumbers),
      shipping_company: line,
      client: client.code,
      consignee: consignee?.code ?? null,
      flow,
      planned,
      late: t.chance(0.09),
      containerPool,
    };
  });

  return { clients, drivers, vehicles, bookings };
}

/** Ce que le seed reconnaît comme ses lignes (le reste de la base n'est jamais touché). */
function demoKeys(reserved) {
  const keys = buildKeys(reserved);
  return {
    clients: keys.clients.map(({ code, name }) => ({ code, name })),
    drivers: keys.drivers.map((d) => d.permit_number),
    vehicles: keys.vehicles.map((v) => v.plate_number),
    bookings: keys.bookings.map((b) => b.booking_number),
    containerPool: keys.bookings.flatMap((b) => b.containerPool),
  };
}

// ─── Attributs fixes ────────────────────────────────────────────────────────────

const PHONE_PLANS = {
  Cameroun: { prefix: '+237', mobile: ['67', '68', '650', '651', '652', '653', '654', '69', '655', '656', '657', '658', '659'], length: 9, landline: '2334' },
  Tchad: { prefix: '+235', mobile: ['66', '63', '99', '65'], length: 8 },
  'République centrafricaine': { prefix: '+236', mobile: ['72', '75', '70'], length: 8 },
};

function phone(t, country, { landline = false } = {}) {
  const plan = PHONE_PLANS[country] ?? PHONE_PLANS.Cameroun;
  for (;;) {
    const start = landline && plan.landline ? plan.landline : t.pick(plan.mobile);
    const candidate = `${plan.prefix}${start}${t.digits(plan.length - start.length)}`;
    if (toE164(candidate) === candidate) return candidate;
  }
}

// ─── Génération ─────────────────────────────────────────────────────────────────

/**
 * @param {Object} options
 * @param {Date} options.now - instant de référence (fin de l'historique)
 * @param {{ id: number, full_name: string, language?: string }} options.actor - compte qui saisit tout
 * @param {Object} [options.reserved] - clés déjà prises dans la base (à ne jamais réutiliser)
 */
function generateDemoData({ now, actor, reserved }) {
  const NOW = new Date(now).getTime();
  const TODAY = doualaDay(NOW);
  const START = addDays(TODAY, -296);
  const keys = buildKeys(reserved);
  const fixed = tools(7341);
  const sim = tools(99173);
  const language = actor.language === 'en' ? 'en' : 'fr';

  // ── Clients ──
  const clients = keys.clients.map((key) => {
    const [name, type, city, region, country, street, domain] = catalog.CLIENTS[key.catalogIndex];
    const company = type !== 'particulier';
    const main = phone(fixed, country, { landline: company && country === 'Cameroun' && fixed.chance(0.35) });
    let second = null;
    if (fixed.chance(company ? 0.45 : 0.2)) {
      do second = phone(fixed, country);
      while (second === main);
    }
    let email = null;
    if (domain) email = `${fixed.pick(['contact', 'info', 'direction', 'logistique', 'operations'])}@${domain}`;
    else if (!company) email = fixed.chance(0.75) ? `${slug(name)}@${fixed.pick(['gmail.com', 'yahoo.fr'])}` : null;
    else email = fixed.chance(0.6) ? `${slug(name).replace(/\./g, '')}@gmail.com` : null;
    return {
      ref: `client:${key.code}`,
      code: key.code,
      name,
      type,
      phone: main,
      phone_2: second,
      email,
      country,
      region,
      city,
      street,
      created_offset: fixed.int(40, 520),
    };
  });
  const clientByCode = new Map(clients.map((c) => [c.code, c]));

  // ── Chauffeurs : rôles fixes (titulaires des tracteurs, des porteurs, remplaçants) ──
  const driverEvents = {
    3: { expiredDaysAgo: 12 },
    11: { expiredDaysAgo: 41 },
    5: { reason: 'conge', sinceDays: 6, untilDays: 12, note: null },
    18: { reason: 'accident', sinceDays: 20, untilDays: null, note: 'Arrêt après un accrochage au carrefour Ndokoti, en attente du certificat médical.' },
    9: { reason: 'suspension', sinceDays: 3, untilDays: 27, note: 'Suspension disciplinaire de 30 jours.' },
    30: { reason: 'autre', sinceDays: 2, untilDays: 5, note: 'Formation à la conduite défensive à Yaoundé.' },
    7: { expiresInDays: 9 },
    20: { expiresInDays: 23 },
  };
  const drivers = catalog.DRIVERS.map(([first, last], index) => {
    const key = keys.drivers[index];
    const porteurDriver = index >= 16 && index < 24;
    const spareCD = index === 28 || index === 29;
    const category = porteurDriver || spareCD ? fixed.pick(['C', 'D', 'C']) : 'E';
    const event = driverEvents[index] ?? {};
    let expiry = addDays(TODAY, fixed.int(140, 1800));
    if (event.expiredDaysAgo) expiry = addDays(TODAY, -event.expiredDaysAgo);
    if (event.expiresInDays) expiry = addDays(TODAY, event.expiresInDays);
    const inactive = Boolean(event.reason);
    return {
      ref: `driver:${key.permit_number}`,
      first_name: first,
      last_name: last,
      phone: phone(fixed, 'Cameroun'),
      email: fixed.chance(0.3) ? `${slug(`${first} ${last}`)}@gmail.com` : null,
      permit_number: key.permit_number,
      permit_category: category,
      permit_expiry: expiry,
      status: inactive ? 'inactif' : 'actif',
      status_reason: inactive ? event.reason : null,
      status_note: inactive ? event.note : null,
      status_until: inactive && event.untilDays ? addDays(TODAY, event.untilDays) : null,
      status_changed_at: inactive ? iso(at(addDays(TODAY, -event.sinceDays), 9)) : null,
      status_changed_by: inactive ? actor.id : null,
      created_at: iso(at(addDays(START, -fixed.int(30, 700)), 10)),
    };
  });

  // ── Véhicules ──
  const tractorModels = catalog.TRUCK_MODELS.filter((m) => m[2] === 'TRACTEUR_SEMI');
  const porteurModels = catalog.TRUCK_MODELS.filter((m) => m[2] === 'PORTEUR');
  const maintenance = { 13: 4, 21: 9 }; // index → en maintenance depuis N jours
  const vehicles = keys.vehicles.map((key, index) => {
    const [brand, model] = fixed.pick(key.type === 'TRACTEUR_SEMI' ? tractorModels : porteurModels);
    const year = fixed.int(2011, 2023);
    const age = 2026 - year;
    return {
      ref: `vehicle:${key.plate_number}`,
      plate_number: key.plate_number,
      trailer_plate_number: key.trailer_plate_number,
      type: key.type,
      brand,
      model,
      year,
      initial_mileage: Math.round((key.type === 'TRACTEUR_SEMI' ? 45000 : 30000) * age + fixed.int(5000, 30000)),
      consumption: key.type === 'TRACTEUR_SEMI' ? fixed.between(34, 41) : fixed.between(24, 29),
      created_at: iso(at(addDays(START, -fixed.int(60, 900)), 11)),
      maintenance_since: maintenance[index] ? iso(at(addDays(TODAY, -maintenance[index]), 8)) : null,
      assignments: [{ driver: index < 24 ? index : null, from: -Infinity }],
    };
  });

  // Changements d'affectation : permis échu ou mise hors service → le titulaire quitte le véhicule.
  const reassign = (driverIndex, replacement, whenMs) => {
    const vehicle = vehicles.find((v) => v.assignments[0].driver === driverIndex);
    vehicle.assignments.push({ driver: replacement, from: whenMs });
  };
  reassign(3, 24, at(addDays(TODAY, -driverEvents[3].expiredDaysAgo + 2), 7));
  reassign(11, 25, at(addDays(TODAY, -driverEvents[11].expiredDaysAgo + 1), 7));
  reassign(5, 26, Date.parse(drivers[5].status_changed_at));
  reassign(18, 28, Date.parse(drivers[18].status_changed_at));
  reassign(9, null, Date.parse(drivers[9].status_changed_at));

  const assignedAt = (vehicle, ms) => {
    let current = null;
    vehicle.assignments.forEach((a) => {
      if (a.from <= ms) current = a.driver;
    });
    return current;
  };
  const assignedNow = new Set(vehicles.map((v) => assignedAt(v, NOW)).filter((d) => d !== null));

  /** Apte à conduire ce véhicule de `from` à `until` : en service, permis valide le jour du départ et adapté. */
  const canDrive = (driverIndex, vehicle, from, until) => {
    const driver = drivers[driverIndex];
    if (!permitFitsVehicle(driver.permit_category, vehicle.type)) return false;
    if (driver.permit_expiry < doualaDay(from)) return false;
    if (driver.status_changed_at && until > Date.parse(driver.status_changed_at)) return false;
    return true;
  };

  // ── Bookings et conteneurs ──
  const bookings = [];
  const containers = [];
  keys.bookings.forEach((key, k) => {
    const client = clientByCode.get(key.client);
    const consignee = key.consignee ? clientByCode.get(key.consignee) : null;
    const validity = { empty: [21, 35], export: [14, 30], import: [10, 25], reposition: [15, 30], hinterland: [20, 40], personal: [12, 20] }[key.flow];
    const start = addDays(START, Math.floor((k * 299) / N_BOOKINGS) + sim.int(-1, 1));
    const end = addDays(start, sim.int(...validity));
    const created = Math.min(at(addDays(start, -sim.int(0, 2)), sim.between(8, 11.5)), NOW - 2 * HOUR);
    const booking = {
      ref: `booking:${key.booking_number}`,
      booking_number: key.booking_number,
      shipping_company: key.shipping_company,
      client_ref: client.ref,
      start_date: start,
      end_date: end,
      planned_quantity: key.planned,
      created_at: iso(created),
      created_by: actor.id,
      flow: key.flow,
      consignee,
      client,
      // Un retard est récent : au-delà de deux mois, le booking aurait été soldé.
      late: key.late && end < addDays(TODAY, -2) && end >= addDays(TODAY, -55),
    };
    bookings.push(booking);
    if (start > TODAY) return;

    const past = end < addDays(TODAY, -1);
    let attached = key.planned;
    let staying = 0; // conteneurs arrivés mais jamais sortis (booking en retard)
    if (booking.late) {
      if (key.planned >= 2 && sim.chance(0.5)) attached = key.planned - 1;
      else staying = 1;
    } else if (!past && start === TODAY) {
      attached = Math.ceil(key.planned / 2); // booking du jour : les premiers conteneurs arrivent
    }

    // Les conteneurs arrivent dans la première moitié de la validité ; les enlèvements s'étalent ensuite.
    const windowStart = at(start, 7);
    const span = Math.max((at(end, 16) - windowStart) * 0.45, HOUR);
    for (let j = 0; j < attached; j += 1) {
      let arrival = windowStart + ((j + sim.rng()) / attached) * span;
      if (arrival > NOW - HOUR) arrival = windowStart + sim.rng() * Math.max(NOW - HOUR - windowStart, 0);
      arrival = workingTime(arrival);
      if (doualaDay(arrival) > end) arrival = at(end, sim.between(7, 15));
      if (arrival > NOW - 30 * MINUTE) continue; // pas encore arrivé : le conteneur n'existe pas encore
      containers.push(buildContainer(booking, key.containerPool[j], arrival, j >= attached - staying));
    }
  });

  function buildContainer(booking, number, arrival, stays) {
    const { flow, client, consignee } = booking;
    let state = 'VIDE';
    let goods = null;
    if (flow === 'export') goods = goodsByLabel.get(sim.pick(catalog.CLIENT_GOODS[client.name]));
    if (flow === 'import') {
      const owner = consignee ?? client;
      const own = catalog.CLIENT_GOODS[owner.name];
      if (own?.length) goods = goodsByLabel.get(sim.pick(own));
      else if (owner.type === 'particulier') goods = sim.pick(catalog.PERSONAL_GOODS);
      else goods = goodsByLabel.get(sim.pick(HINTERLAND_GOODS));
    }
    if (flow === 'hinterland') goods = goodsByLabel.get(sim.pick(HINTERLAND_GOODS));
    if (flow === 'personal') goods = sim.pick(catalog.PERSONAL_GOODS);

    let type;
    let category = 'standard';
    if (goods) {
      state = 'PLEIN';
      [, category] = goods;
      type = sim.pick(goods[2]);
    } else {
      // Vide : du type qu'utilise le chargeur (frigorifique pour la banane, citerne pour l'huile…).
      const usual = flow === 'empty' ? goodsByLabel.get(sim.pick(catalog.CLIENT_GOODS[(consignee ?? client).name] ?? ['Cacao en fèves'])) : null;
      if (usual && usual[1] !== 'standard') {
        [, category] = usual;
        type = sim.pick(usual[2]);
      } else {
        type = sim.weighted([['40HC', 35], ['40FT', 25], ['20FT', 40]]);
      }
    }
    return {
      ref: `container:${number}`,
      container_number: number,
      type,
      state,
      category,
      merchandise: goods ? goods[0] : null,
      booking_ref: booking.ref,
      client_ref: client.ref,
      consignee_ref: consignee?.ref ?? null,
      created_by: actor.id,
      booking,
      arrivalMs: arrival,
      stays,
    };
  }

  // ── Plan des sorties de chaque conteneur ──
  const place = (client) => ({
    destination_type: 'client',
    destination_name: client.name,
    destination_address: client.country === 'Cameroun' ? `${client.street}, ${client.city}` : `${client.street}, ${client.city} (${client.country})`,
    route: catalog.CITY_ROUTES[client.city] ?? 'douala',
  });
  const seal = (booking) => {
    const prefix = catalog.SHIPPING_LINES.find(([name]) => name === booking.shipping_company)[4];
    return `${prefix}${sim.digits(7)}`;
  };
  const visit = () => {
    const [name, note, address] = sim.pick(catalog.CUSTOMS_VISITS);
    return { destination_type: 'autre', destination_name: name, destination_address: address, reason: 'autre', reason_note: note, route: 'douala', processed: false, visit: true };
  };

  containers.forEach((container) => {
    const { booking } = container;
    const target = booking.consignee ?? booking.client;
    const steps = [];
    let gapHours;
    if (booking.flow === 'empty') {
      gapHours = sim.between(3, 96);
      if (!booking.consignee && sim.chance(0.1)) {
        const [name, address, route] = sim.pick(catalog.OTHER_YARDS);
        steps.push({ destination_type: 'parc', destination_name: name, destination_address: address, reason: 'transfert', route, processed: true });
      } else {
        // Une livraison sur quatre attend le retour du bon de livraison signé avant d'être « traitée ».
        const confirmLater = sim.chance(0.25);
        steps.push({ ...place(target), reason: 'livraison', processed: !confirmLater, confirmLater });
      }
    } else if (booking.flow === 'reposition') {
      gapHours = sim.between(24, 140);
      const [name, address, route] = catalog.TERMINALS[0];
      steps.push({ destination_type: 'terminal', destination_name: name, destination_address: address, reason: 'retour_vide', route, processed: true });
    } else if (booking.flow === 'export') {
      gapHours = sim.between(24, 192);
      if (sim.chance(0.22)) steps.push(visit());
      const [name, address, route] = sim.chance(0.2) ? catalog.TERMINALS[1] : catalog.TERMINALS[0];
      steps.push({
        destination_type: 'terminal',
        destination_name: name,
        destination_address: address,
        reason: 'export',
        vessel_name: sim.pick(catalog.VESSELS[booking.shipping_company]),
        voyage_number: `${sim.int(100, 699)}${sim.pick(['N', 'S', 'E', 'W'])}`,
        route,
        processed: true,
      });
    } else {
      gapHours = booking.flow === 'import' ? sim.between(6, 120) : sim.between(24, 144);
      if (booking.flow === 'import' && sim.chance(0.14)) steps.push(visit());
      const confirmLater = sim.chance(0.2);
      steps.push({ ...place(target), reason: 'livraison', processed: !confirmLater, confirmLater });
    }
    steps.forEach((step) => {
      step.seal_number = container.state === 'PLEIN' ? seal(booking) : null;
      step.notes = step.visit ? 'Sortie temporaire pour visite, retour prévu dans la journée.' : sim.pick(catalog.EXIT_NOTES);
    });
    container.steps = container.stays ? [] : steps;
    // Enlèvement avant la fin de validité du booking : les vides attendent leur chargeur sur le parc.
    const endMs = at(booking.end_date, 16);
    const room = Math.max(endMs - container.arrivalMs, 3 * HOUR);
    const wait = ['empty', 'reposition'].includes(booking.flow) ? Math.max(3 * HOUR, sim.between(0.3, 1) * room) : gapHours * HOUR;
    container.firstExit = container.arrivalMs + Math.min(wait, room);
  });

  // Quelques sorties annulées puis ressaisies (erreur de saisie corrigée).
  containers
    .filter((c) => c.steps.length === 1 && !c.booking.late && c.firstExit < NOW - 5 * DAY && c.booking.end_date < addDays(TODAY, -5))
    .filter((_, index) => index % 61 === 7)
    .slice(0, 3)
    .forEach((container) => {
      container.steps.unshift({ ...container.steps[0], cancelled: true, cancel_reason: sim.pick(catalog.CANCEL_REASONS) });
    });

  // Départs du jour : trois conteneurs du parc partent dans les dernières heures ouvrées, sur les
  // trajets les plus longs, pour qu'il y ait toujours des camions en route quelle que soit l'heure.
  const lastDeparture = () => {
    const hour = doualaHour(NOW);
    if (hour >= 8 && hour <= 17.5) return NOW - sim.between(1, 2) * HOUR;
    const day = hour < 8 ? addDays(TODAY, -1) : TODAY;
    return at(day, sim.between(15, 16.5));
  };
  const routeHours = (container) => {
    const step = container.steps.find((s) => !s.visit && !s.cancelled);
    return step ? catalog.ROUTES[step.route][1] : 0;
  };
  containers
    .filter((c) => c.steps.length && !c.steps[0].visit && !c.steps[0].cancelled && c.firstExit > NOW && c.arrivalMs < NOW - 8 * HOUR)
    .sort((a, b) => routeHours(b) - routeHours(a) || a.container_number.localeCompare(b.container_number))
    .slice(0, 3)
    .forEach((container) => {
      container.firstExit = lastDeparture();
    });

  // ── Simulation chronologique : chaque sortie prend un véhicule libre et un chauffeur apte ──
  const movements = [];
  const missions = [];
  const vehicleBusy = new Map(vehicles.map((v) => [v.ref, -Infinity]));
  const driverBusy = new Map(drivers.map((_, index) => [index, -Infinity]));
  let movementSeq = 0;

  const addMovement = (container, fields) => {
    movementSeq += 1;
    const movement = {
      ref: `movement:${movementSeq}`,
      container_ref: container.ref,
      vehicle_ref: null,
      driver_ref: null,
      user_id: actor.id,
      source: 'app',
      cancelled_at: null,
      cancelled_by: null,
      cancel_reason: null,
      ...fields,
    };
    movements.push(movement);
    return movement;
  };

  containers.forEach((container) => {
    container.seq = 0;
    container.status = 'en_attente';
    container.last_movement_type = 'IN';
    container.departure = null;
    container.lastEvent = container.arrivalMs;
    container.seq += 1;
    addMovement(container, { movement_type: 'IN', seq: 1, movement_datetime: iso(container.arrivalMs), created_at: iso(container.arrivalMs) });
  });

  const queue = [];
  const enqueue = (event) => {
    let index = queue.length;
    while (index > 0 && queue[index - 1].time > event.time) index -= 1;
    queue.splice(index, 0, event);
  };
  containers.forEach((container) => {
    if (container.steps.length) enqueue({ time: workingTime(container.firstExit), container, step: 0 });
  });

  const durationOf = (step) => {
    if (step.cancelled) return sim.between(20, 45) * MINUTE;
    if (step.visit) return sim.between(3, 9) * HOUR;
    return catalog.ROUTES[step.route][1] * sim.between(0.85, 1.25) * HOUR;
  };

  function chooseCrew(container, step, startMs, duration) {
    const until = startMs + duration;
    const fits = vehicles.filter((vehicle) => {
      if (vehicleBusy.get(vehicle.ref) > startMs) return false;
      if (Date.parse(vehicle.created_at) > startMs) return false;
      if (vehicle.maintenance_since && until > Date.parse(vehicle.maintenance_since)) return false;
      if (vehicle.type === 'PORTEUR') {
        if (!PORTEUR_CONTAINER_TYPES.includes(container.type)) return false;
        if (catalog.ROUTES[step.route][1] > 6) return false;
      }
      return true;
    });
    const options = [];
    fits.forEach((vehicle) => {
      const holder = assignedAt(vehicle, startMs);
      if (holder !== null) {
        if (driverBusy.get(holder) <= startMs && canDrive(holder, vehicle, startMs, until)) options.push({ vehicle, driver: holder });
        return;
      }
      // Véhicule sans titulaire : un remplaçant en service, sans véhicule à lui.
      const spare = drivers
        .map((_, index) => index)
        .filter((index) => !vehicles.some((v) => assignedAt(v, startMs) === index))
        .find((index) => driverBusy.get(index) <= startMs && canDrive(index, vehicle, startMs, until));
      if (spare !== undefined) options.push({ vehicle, driver: spare });
    });
    return options.length ? sim.pick(options) : null;
  }

  while (queue.length) {
    const { time: wanted, container, step: stepIndex } = queue.shift();
    const step = container.steps[stepIndex];
    let startMs = workingTime(Math.max(wanted, container.lastEvent + HOUR));
    if (startMs > NOW - 20 * MINUTE) continue; // pas encore parti : le conteneur attend sur le parc
    if (startMs !== wanted && startMs > wanted) {
      enqueue({ time: startMs, container, step: stepIndex });
      continue;
    }
    const duration = durationOf(step);
    const crew = chooseCrew(container, step, startMs, duration);
    if (!crew) {
      enqueue({ time: workingTime(startMs + 45 * MINUTE), container, step: stepIndex });
      continue;
    }
    startMs = Math.round(startMs / MINUTE) * MINUTE;
    const endMs = Math.round((startMs + duration) / MINUTE) * MINUTE;
    const { vehicle, driver } = crew;

    container.seq += 1;
    const out = addMovement(container, {
      movement_type: 'OUT',
      seq: container.seq,
      movement_datetime: iso(startMs),
      created_at: iso(startMs),
      vehicle_ref: vehicle.ref,
      driver_ref: drivers[driver].ref,
    });
    const mission = {
      vehicle_ref: vehicle.ref,
      container_ref: container.ref,
      movement_ref: out.ref,
      driver_ref: drivers[driver].ref,
      started_at: out.movement_datetime,
      ended_at: null,
      ended_by: null,
      cancelled_at: null,
      created_by: actor.id,
      created_at: out.movement_datetime,
    };
    missions.push(mission);
    out.step = step;
    out.processed = Boolean(step.processed);

    // Instantané du bon au moment de la sortie (avant que le conteneur ne change).
    const firstIn = movements.find((m) => m.container_ref === container.ref && m.seq === 1);
    out.snapshotState = { arrived_at: firstIn.movement_datetime, exited_at: out.movement_datetime, vehicle, driver: drivers[driver] };

    if (step.cancelled) {
      const cancelMs = endMs;
      out.cancelled_at = iso(cancelMs);
      out.cancelled_by = actor.id;
      out.cancel_reason = step.cancel_reason;
      mission.cancelled_at = iso(cancelMs);
      container.seq -= 1; // le rang annulé se libère pour la sortie ressaisie
      vehicleBusy.set(vehicle.ref, cancelMs);
      driverBusy.set(driver, cancelMs);
      container.lastEvent = cancelMs;
      enqueue({ time: cancelMs + sim.between(15, 60) * MINUTE, container, step: stepIndex + 1 });
      continue;
    }

    container.status = step.processed ? 'traite' : 'en_cours';
    container.last_movement_type = 'OUT';
    container.departure = startMs;
    container.lastEvent = startMs;

    if (step.visit) {
      // Retour sur le parc (recordIn) : la mission se termine à l'arrivée.
      if (endMs <= NOW) {
        container.seq += 1;
        addMovement(container, {
          movement_type: 'IN',
          seq: container.seq,
          movement_datetime: iso(endMs),
          created_at: iso(endMs),
          vehicle_ref: vehicle.ref,
          driver_ref: drivers[driver].ref,
        });
        mission.ended_at = iso(endMs);
        mission.ended_by = actor.id;
        container.last_movement_type = 'IN';
        container.lastEvent = endMs;
        vehicleBusy.set(vehicle.ref, endMs);
        driverBusy.set(driver, endMs);
        enqueue({ time: endMs + sim.between(2, 20) * HOUR, container, step: stepIndex + 1 });
      } else {
        vehicleBusy.set(vehicle.ref, Infinity);
        driverBusy.set(driver, Infinity);
      }
      continue;
    }

    if (endMs <= NOW) {
      mission.ended_at = iso(endMs);
      mission.ended_by = actor.id;
      vehicleBusy.set(vehicle.ref, endMs);
      driverBusy.set(driver, endMs);
    } else {
      vehicleBusy.set(vehicle.ref, Infinity);
      driverBusy.set(driver, Infinity);
    }
    // Livraison à confirmer : marquée « traitée » plus tard (markTreated), sans nouveau mouvement.
    if (step.confirmLater && startMs + sim.between(2, 10) * DAY <= NOW) container.status = 'traite';
  }

  // ── Conteneurs : état final (mêmes champs que containerLifecycleModel) ──
  const containerRows = containers.map((c) => ({
    ref: c.ref,
    container_number: c.container_number,
    type: c.type,
    state: c.state,
    category: c.category,
    merchandise: c.merchandise,
    booking_ref: c.booking_ref,
    client_ref: c.client_ref,
    consignee_ref: c.consignee_ref,
    status: c.status,
    is_processed: c.status === 'traite',
    last_movement_type: c.last_movement_type,
    arrival_datetime: iso(c.arrivalMs),
    departure_datetime: c.departure === null ? null : iso(c.departure),
    created_at: iso(c.arrivalMs),
    created_by: actor.id,
  }));
  const containerByRef = new Map(containerRows.map((c) => [c.ref, c]));
  const bookingByRef = new Map(bookings.map((b) => [b.ref, b]));
  const clientByRef = new Map(clients.map((c) => [c.ref, c]));

  // ── Bons de sortie : un par sortie, numérotés dans l'ordre d'émission ──
  const counters = new Map();
  const card = (client) => (client ? { id: client.ref, code: client.code, name: client.name, phone: client.phone } : null);
  const outs = movements.filter((m) => m.movement_type === 'OUT').sort((a, b) => Date.parse(a.movement_datetime) - Date.parse(b.movement_datetime));
  const exitDocuments = outs.map((movement) => {
    const container = containerByRef.get(movement.container_ref);
    const booking = bookingByRef.get(container.booking_ref);
    const { step } = movement;
    const { vehicle, driver } = movement.snapshotState;
    const year = doualaDay(Date.parse(movement.movement_datetime)).slice(0, 4);
    const number = (counters.get(year) ?? 0) + 1;
    counters.set(year, number);
    return {
      movement_ref: movement.ref,
      container_ref: container.ref,
      document_number: `BS-${year}-${String(number).padStart(6, '0')}`,
      verification_code: generateVerificationCode(),
      destination_type: step.destination_type,
      destination_name: step.destination_name,
      destination_address: step.destination_address ?? null,
      reason: step.reason,
      reason_note: step.reason_note ?? null,
      vessel_name: step.vessel_name ?? null,
      voyage_number: step.voyage_number ?? null,
      seal_number: step.seal_number,
      notes: step.notes,
      processed: movement.processed,
      language,
      issued_by: actor.id,
      issued_at: movement.movement_datetime,
      cancelled_at: movement.cancelled_at,
      cancelled_by: movement.cancelled_by,
      cancel_reason: movement.cancel_reason,
      snapshot: {
        container: { number: container.container_number, type: container.type, state: container.state, category: container.category, merchandise: container.merchandise },
        booking: { id: booking.ref, number: booking.booking_number, shipping_company: booking.shipping_company },
        shipper: card(clientByRef.get(container.client_ref)),
        consignee: card(container.consignee_ref ? clientByRef.get(container.consignee_ref) : null),
        vehicle: { id: vehicle.ref, plate_number: vehicle.plate_number, trailer_plate_number: vehicle.trailer_plate_number, type: vehicle.type },
        driver: { id: driver.ref, name: `${driver.first_name} ${driver.last_name}`, phone: driver.phone, permit_number: driver.permit_number },
        issuer: { id: actor.id, name: actor.full_name ?? null },
        arrived_at: movement.snapshotState.arrived_at,
        exited_at: movement.snapshotState.exited_at,
      },
    };
  });

  // ── Carburant : le compteur avance avec les trajets, plein à plein ──
  const fuel = [];
  vehicles.forEach((vehicle) => {
    const own = missions.filter((m) => m.vehicle_ref === vehicle.ref && !m.cancelled_at);
    const kmByDay = new Map();
    const routeByDay = new Map();
    own.forEach((mission) => {
      const step = movements.find((m) => m.ref === mission.movement_ref).step;
      const km = step.visit ? 24 : catalog.ROUTES[step.route][0];
      // Les kilomètres se répartissent sur toute la durée du trajet ; ceux d'un trajet encore en
      // cours ne comptent que jusqu'à aujourd'hui.
      const from = Date.parse(mission.started_at);
      const to = mission.ended_at ? Date.parse(mission.ended_at) : from + (step.visit ? 6 : catalog.ROUTES[step.route][1]) * HOUR;
      const days = [];
      for (let day = doualaDay(from); day <= doualaDay(to); day = addDays(day, 1)) days.push(day);
      days
        .filter((day) => day <= TODAY)
        .forEach((day) => {
          kmByDay.set(day, (kmByDay.get(day) ?? 0) + km / days.length);
          if (catalog.STATIONS_ROUTE[step.route]) routeByDay.set(day, step.route);
        });
    });
    const firstDay = doualaDay(Math.max(Date.parse(vehicle.created_at), dayMs(START)));
    const stopDay = vehicle.maintenance_since ? doualaDay(Date.parse(vehicle.maintenance_since)) : addDays(TODAY, 1);
    const home = fixed.pick(catalog.STATIONS_DOUALA);
    let odometer = vehicle.initial_mileage;
    let acc = 0;
    let threshold = vehicle.type === 'TRACTEUR_SEMI' ? sim.int(520, 820) : sim.int(380, 620);
    for (let day = firstDay; day <= TODAY && day < stopDay; day = addDays(day, 1)) {
      const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
      const local = weekday === 0 ? 0 : sim.between(15, 35); // navettes port – parc et courses en ville
      const km = (kmByDay.get(day) ?? 0) + local;
      odometer += km;
      acc += km;
      if (acc >= threshold) {
        const liters = round2(((acc * vehicle.consumption) / 100) * sim.between(0.97, 1.03));
        const route = routeByDay.get(day);
        fuel.push({
          vehicle_ref: vehicle.ref,
          quantity_liters: liters,
          amount: round2(liters * catalog.DIESEL_PRICE),
          mileage: Math.round(odometer),
          station: route ? sim.pick(catalog.STATIONS_ROUTE[route]) : sim.chance(0.7) ? home : sim.pick(catalog.STATIONS_DOUALA),
          transaction_date: day,
          created_at: iso(at(day, sim.between(7, 18))),
          created_by: actor.id,
          onRoute: Boolean(route),
        });
        acc = 0;
        threshold = vehicle.type === 'TRACTEUR_SEMI' ? sim.int(520, 820) : sim.int(380, 620);
      }
    }
  });

  // Quelques anomalies réalistes : prix du litre hors réseau sur un corridor, surconsommation.
  const eligible = (vehicleRef, row) => {
    const own = fuel.filter((f) => f.vehicle_ref === vehicleRef);
    return own.indexOf(row) >= 4 && row.transaction_date >= addDays(START, 40);
  };
  // Deux anciennes et une récente de chaque sorte : l'alerte du tableau de bord porte sur 30 jours.
  const recent = (row) => row.transaction_date >= addDays(TODAY, -25);
  const spread = (rows, step, offset) => [
    ...rows.filter((row) => !recent(row)).filter((_, i) => i % step === offset).slice(0, 2),
    ...rows.filter(recent).slice(-1),
  ];
  const priced = spread(fuel.filter((f) => f.onRoute && eligible(f.vehicle_ref, f)), 23, 5);
  priced.forEach((row) => {
    row.station = sim.pick(catalog.STATIONS_OFF_NETWORK);
    row.amount = round2(row.quantity_liters * sim.int(1310, 1360));
  });
  spread(
    fuel.filter((f) => !priced.includes(f) && f.quantity_liters <= 380 && eligible(f.vehicle_ref, f)),
    97,
    11
  ).forEach((row) => {
    row.quantity_liters = round2(row.quantity_liters * 2.4);
    row.amount = round2(row.quantity_liters * catalog.DIESEL_PRICE);
  });

  // ── Lignes finales ──
  const driverRows = drivers.map((d) => ({ ...d }));
  const vehicleRows = vehicles.map((vehicle) => {
    const holder = assignedAt(vehicle, NOW);
    const readings = fuel.filter((f) => f.vehicle_ref === vehicle.ref).map((f) => f.mileage);
    const open = missions.some((m) => m.vehicle_ref === vehicle.ref && !m.ended_at && !m.cancelled_at);
    let status = 'disponible';
    if (open) status = 'en_mission';
    else if (vehicle.maintenance_since) status = 'maintenance';
    // Dernière modification : la mise en maintenance (date lue par le tableau de bord), sinon le dernier
    // changement de statut (mission) ou de compteur (plein).
    const events = [
      Date.parse(vehicle.created_at),
      ...missions.filter((m) => m.vehicle_ref === vehicle.ref).flatMap((m) => [m.started_at, m.ended_at].filter(Boolean).map(Date.parse)),
      ...fuel.filter((f) => f.vehicle_ref === vehicle.ref).map((f) => Date.parse(f.created_at)),
    ].filter((ms) => ms <= NOW);
    const updatedAt = status === 'maintenance' ? vehicle.maintenance_since : iso(Math.max(...events));
    return {
      ref: vehicle.ref,
      plate_number: vehicle.plate_number,
      trailer_plate_number: vehicle.trailer_plate_number,
      type: vehicle.type,
      brand: vehicle.brand,
      model: vehicle.model,
      year: vehicle.year,
      mileage: readings.length ? Math.max(...readings) : vehicle.initial_mileage,
      driver_ref: holder === null ? null : drivers[holder].ref,
      status,
      created_at: vehicle.created_at,
      updated_at: updatedAt,
      maintenance_since: vehicle.maintenance_since,
    };
  });

  // Un client existe avant son premier booking.
  const firstBooking = new Map();
  bookings.forEach((b) => {
    [b.client_ref].forEach((ref) => {
      const current = firstBooking.get(ref);
      if (!current || Date.parse(b.created_at) < current) firstBooking.set(ref, Date.parse(b.created_at));
    });
  });
  const clientRows = clients.map(({ created_offset: offset, ...client }) => {
    let created = at(addDays(START, -offset), 10);
    const first = firstBooking.get(client.ref);
    if (first && first < created) created = first - DAY;
    return { ...client, created_at: iso(created) };
  });

  return {
    clients: clientRows,
    drivers: driverRows,
    vehicles: vehicleRows,
    bookings: bookings.map(({ flow: _f, consignee: _c, client: _cl, late: _l, ...row }) => row),
    containers: containerRows,
    movements: movements.map(({ step: _s, processed: _p, snapshotState: _st, ...row }) => row),
    missions,
    exitDocuments,
    fuel: fuel.map(({ onRoute: _o, ...row }) => row),
    counters: [...counters].map(([year, last]) => ({ year: Number(year), last_number: last })),
  };
}

// Marchandises acheminées vers l'hinterland (Tchad, RCA).
const HINTERLAND_GOODS = [
  'Riz parfumé en sacs',
  'Sucre en sacs',
  'Ciment en sacs',
  'Engrais NPK',
  'Pièces détachées automobiles',
  'Fûts de lubrifiants',
  'Groupe électrogène industriel',
  'Matériel électronique',
  'Farine de blé',
];

module.exports = { generateDemoData, demoKeys, isoCheckDigit };
