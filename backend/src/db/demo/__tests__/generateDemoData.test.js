const { generateDemoData, demoKeys, isoCheckDigit } = require('../generateDemoData');
const { CLIENT_TYPES } = require('../../../constants/clientTypes');
const { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_CATEGORIES } = require('../../../constants/containers');
const { PERMIT_NUMBER_PATTERN, permitFitsVehicle, effectiveStatus } = require('../../../constants/drivers');
const { BOOKING_NUMBER_PATTERN } = require('../../../constants/bookings');
const { DESTINATION_TYPES, EXIT_REASONS, DOCUMENT_NUMBER_PATTERN, VERIFICATION_CODE_PATTERN } = require('../../../constants/exits');
const { CONSUMPTION_ANOMALY_RATIO, PRICE_ANOMALY_RATIO, ANOMALY_MIN_SAMPLES, PRICE_REFERENCE_DAYS } = require('../../../constants/fuel');
const { toE164 } = require('../../../utils/phone');
const { drivingRefusal } = require('../../../utils/driverEligibility');

// Jeu de démonstration : chaque règle de l'application est vérifiée sur le jeu produit, comme si
// toutes ces données avaient été saisies par l'interface.

const NOW = new Date('2026-10-25T13:00:00Z'); // 14:00 à Douala
const TODAY = '2026-10-25';
const ACTOR = { id: 4, full_name: 'Administrateur', language: 'fr' };
const RESERVED = {
  clientCodes: ['CLI0051'],
  clientNames: ['pullman'],
  plates: ['TRSRLT0018'],
  bookingNumbers: ['ZU1425001'],
  containerNumbers: ['ZKUM00035'],
  permitNumbers: [],
};

const data = generateDemoData({ now: NOW, actor: ACTOR, reserved: RESERVED });
const byRef = (rows) => new Map(rows.map((row) => [row.ref, row]));
const clients = byRef(data.clients);
const drivers = byRef(data.drivers);
const vehicles = byRef(data.vehicles);
const bookings = byRef(data.bookings);
const containers = byRef(data.containers);
const movements = byRef(data.movements);

const douala = (date) => new Date(new Date(date).getTime() + 3600000).toISOString();
const doualaDay = (date) => douala(date).slice(0, 10);
const time = (date) => new Date(date).getTime();
const unique = (values) => new Set(values).size === values.length;
const movementsOf = (containerRef) =>
  data.movements.filter((movement) => movement.container_ref === containerRef).sort((a, b) => a.seq - b.seq || time(a.movement_datetime) - time(b.movement_datetime));

/** Statut d'un chauffeur à un instant passé : hors service seulement depuis sa mise hors service. */
function driverAt(driver, instant) {
  if (driver.status === 'inactif' && time(driver.status_changed_at) <= time(instant)) return driver;
  return { ...driver, status: 'actif', status_reason: null };
}

describe('clés du jeu (ce que le seed reconnaît comme sien)', () => {
  it('ne dépendent pas de la date : un seed relancé plus tard retrouve et remplace ses lignes', () => {
    const later = generateDemoData({ now: new Date('2027-03-02T09:00:00Z'), actor: ACTOR, reserved: RESERVED });
    const keys = (set) => ({
      clients: set.clients.map((c) => ({ code: c.code, name: c.name })),
      drivers: set.drivers.map((d) => d.permit_number),
      vehicles: set.vehicles.map((v) => v.plate_number),
      bookings: set.bookings.map((b) => b.booking_number),
    });
    expect(keys(later)).toEqual(keys(data));
    const { containerPool, ...own } = demoKeys(RESERVED);
    expect(own).toEqual(keys(data));
    // Les conteneurs dépendent de la date (ceux qui ne sont pas encore arrivés n'existent pas) : ils
    // viennent d'un réservoir de numéros fixe, et le seed les reconnaît par leur booking.
    [...data.containers, ...later.containers].forEach((c) => expect(containerPool).toContain(c.container_number));
  });

  it('évite les clés déjà prises par d’autres données (import réel, saisies)', () => {
    expect(data.clients.map((c) => c.code)).not.toContain('CLI0051');
    expect(data.clients.map((c) => c.name.toLowerCase())).not.toContain('pullman');
    expect(data.vehicles.map((v) => v.plate_number)).not.toContain('TRSRLT0018');
  });
});

describe('clients', () => {
  it('ont un code CLI unique, un nom unique et réaliste, sans numéro de série', () => {
    expect(unique(data.clients.map((c) => c.code))).toBe(true);
    expect(unique(data.clients.map((c) => c.name.toLowerCase()))).toBe(true);
    data.clients.forEach((client) => {
      expect(client.code).toMatch(/^CLI\d{4}$/);
      expect(client.name).not.toMatch(/\s\d+$/);
    });
  });

  it('couvrent les quatre catégories, avec des clients de l’hinterland hors du Cameroun', () => {
    CLIENT_TYPES.forEach((type) => expect(data.clients.some((c) => c.type === type)).toBe(true));
    data.clients.filter((c) => c.type === 'hinterland').forEach((c) => expect(c.country).not.toBe('Cameroun'));
  });

  it('ont des téléphones valides au format E.164 (le second différent du premier) et des e-mails valides', () => {
    data.clients.forEach((client) => {
      expect(toE164(client.phone)).toBe(client.phone);
      if (client.phone_2) {
        expect(toE164(client.phone_2)).toBe(client.phone_2);
        expect(client.phone_2).not.toBe(client.phone);
      }
      if (client.email) expect(client.email).toMatch(/^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$/);
      expect(client.city && client.region && client.country && client.street).toBeTruthy();
    });
  });

  it('existent avant leur premier booking', () => {
    data.bookings.forEach((booking) => {
      expect(time(clients.get(booking.client_ref).created_at)).toBeLessThanOrEqual(time(booking.created_at));
    });
  });
});

describe('chauffeurs', () => {
  it('ont un nom complet unique, un téléphone valide et un permis bien formé', () => {
    expect(unique(data.drivers.map((d) => `${d.first_name} ${d.last_name}`))).toBe(true);
    expect(unique(data.drivers.map((d) => d.permit_number))).toBe(true);
    data.drivers.forEach((driver) => {
      expect(toE164(driver.phone)).toBe(driver.phone);
      expect(driver.permit_number).toMatch(PERMIT_NUMBER_PATTERN);
      expect(['C', 'D', 'E']).toContain(driver.permit_category);
      expect(driver.permit_expiry).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  it('respectent la cohérence statut / motif de la base (contrainte drivers_status_reason_consistency_check)', () => {
    data.drivers.forEach((driver) => {
      if (driver.status === 'actif') {
        expect([driver.status_reason, driver.status_note, driver.status_until]).toEqual([null, null, null]);
      } else {
        expect(driver.status_reason).toBeTruthy();
        if (driver.status_reason === 'autre') expect(driver.status_note.length).toBeGreaterThanOrEqual(3);
        if (driver.status_until) expect(driver.status_until >= TODAY).toBe(true);
        expect(time(driver.status_changed_at)).toBeLessThanOrEqual(time(NOW));
      }
    });
  });

  it('donnent du contenu aux alertes : hors service avec motif, permis expirés, permis qui expirent bientôt', () => {
    const reasons = data.drivers.filter((d) => d.status === 'inactif').map((d) => d.status_reason);
    expect(reasons).toEqual(expect.arrayContaining(['conge', 'accident', 'suspension']));
    const expired = data.drivers.filter((d) => d.status === 'actif' && d.permit_expiry < TODAY);
    expect(expired.length).toBeGreaterThanOrEqual(2);
    const soon = data.drivers.filter((d) => d.permit_expiry >= TODAY && d.permit_expiry <= '2026-11-24');
    expect(soon.length).toBeGreaterThanOrEqual(2);
  });
});

describe('véhicules', () => {
  it('ont des immatriculations uniques ; un tracteur a sa semi-remorque, un porteur n’en a pas', () => {
    const plates = data.vehicles.flatMap((v) => [v.plate_number, v.trailer_plate_number].filter(Boolean));
    expect(unique(plates)).toBe(true);
    data.vehicles.forEach((vehicle) => {
      expect(vehicle.plate_number).toMatch(/^[A-Z0-9]{4,50}$/);
      expect(['TRACTEUR_SEMI', 'PORTEUR']).toContain(vehicle.type);
      if (vehicle.type === 'TRACTEUR_SEMI') expect(vehicle.trailer_plate_number).toMatch(/^[A-Z0-9]{4,50}$/);
      else expect(vehicle.trailer_plate_number).toBeNull();
      expect(vehicle.brand && vehicle.model && vehicle.year).toBeTruthy();
      expect(vehicle.year).toBeLessThanOrEqual(2027);
    });
  });

  it('ont au plus un chauffeur, apte aujourd’hui à conduire ce type de véhicule', () => {
    const assigned = data.vehicles.map((v) => v.driver_ref).filter(Boolean);
    expect(unique(assigned)).toBe(true);
    data.vehicles
      .filter((v) => v.driver_ref)
      .forEach((vehicle) => {
        expect(drivingRefusal(drivers.get(vehicle.driver_ref), { vehicleType: vehicle.type, today: TODAY })).toBeNull();
      });
    expect(data.vehicles.some((v) => !v.driver_ref)).toBe(true);
  });

  it('ont un statut qui suit les missions : « en mission » si et seulement si une mission est ouverte', () => {
    data.vehicles.forEach((vehicle) => {
      const open = data.missions.filter((m) => m.vehicle_ref === vehicle.ref && !m.ended_at && !m.cancelled_at);
      expect(open.length).toBeLessThanOrEqual(1);
      expect(vehicle.status === 'en_mission').toBe(open.length === 1);
    });
    expect(data.vehicles.some((v) => v.status === 'en_mission')).toBe(true);
    expect(data.vehicles.some((v) => v.status === 'maintenance')).toBe(true);
  });

  it('datent leur dernière modification : début de la maintenance (tableau de bord), sinon dernier événement passé', () => {
    data.vehicles.forEach((vehicle) => {
      expect(time(vehicle.updated_at)).toBeLessThanOrEqual(time(NOW));
      expect(time(vehicle.updated_at)).toBeGreaterThanOrEqual(time(vehicle.created_at));
      if (vehicle.status === 'maintenance') expect(vehicle.updated_at).toBe(vehicle.maintenance_since);
    });
  });

  it('ont un compteur égal au dernier relevé de carburant', () => {
    data.vehicles.forEach((vehicle) => {
      const readings = data.fuel.filter((f) => f.vehicle_ref === vehicle.ref).map((f) => f.mileage);
      if (readings.length) expect(vehicle.mileage).toBe(Math.max(...readings));
    });
  });
});

describe('bookings', () => {
  it('ont un numéro au format de l’application, unique, des dates cohérentes et une quantité prévue', () => {
    expect(unique(data.bookings.map((b) => b.booking_number))).toBe(true);
    data.bookings.forEach((booking) => {
      expect(booking.booking_number).toMatch(BOOKING_NUMBER_PATTERN);
      expect(booking.end_date >= booking.start_date).toBe(true);
      expect(booking.planned_quantity).toBeGreaterThanOrEqual(1);
      expect(booking.planned_quantity).toBeLessThanOrEqual(9999);
    });
  });

  it('n’ont jamais plus de conteneurs que prévu', () => {
    data.bookings.forEach((booking) => {
      const attached = data.containers.filter((c) => c.booking_ref === booking.ref).length;
      expect(attached).toBeLessThanOrEqual(booking.planned_quantity);
    });
  });

  it('prennent les quatre statuts (calculés comme bookingModel.STATUS_SQL)', () => {
    const statusOf = (booking) => {
      const own = data.containers.filter((c) => c.booking_ref === booking.ref);
      const remaining = Math.max(booking.planned_quantity, own.length) - own.filter((c) => c.is_processed).length;
      if (own.length > 0 && remaining === 0) return 'cloture';
      if (remaining > 0 && booking.end_date < TODAY) return 'retard';
      if (own.some((c) => ['en_cours', 'traite'].includes(c.status))) return 'en_cours';
      return 'en_attente';
    };
    const counts = data.bookings.reduce((acc, b) => ({ ...acc, [statusOf(b)]: (acc[statusOf(b)] ?? 0) + 1 }), {});
    ['cloture', 'retard', 'en_cours', 'en_attente'].forEach((status) => expect(counts[status]).toBeGreaterThan(0));
    expect(counts.retard).toBeLessThan(data.bookings.length * 0.15);
    // Un booking en retard est récent : un retard de plusieurs mois aurait été soldé depuis longtemps.
    data.bookings.filter((b) => statusOf(b) === 'retard').forEach((b) => expect(b.end_date >= '2026-08-26').toBe(true));
  });
});

describe('conteneurs', () => {
  it('ont un numéro ISO 6346 valide (clé de contrôle) et unique', () => {
    expect(isoCheckDigit('MSKU123456')).toBe(isoCheckDigit('MSKU123456'));
    expect(isoCheckDigit('CSQU305438')).toBe(3); // exemple de la norme
    expect(unique(data.containers.map((c) => c.container_number))).toBe(true);
    data.containers.forEach((container) => {
      expect(container.container_number).toMatch(/^[A-Z]{3}U\d{7}$/);
      expect(Number(container.container_number[10])).toBe(isoCheckDigit(container.container_number.slice(0, 10)));
    });
  });

  it('ont des valeurs du référentiel, une marchandise si et seulement s’ils sont pleins', () => {
    data.containers.forEach((container) => {
      expect(CONTAINER_TYPES).toContain(container.type);
      expect(CONTAINER_STATES).toContain(container.state);
      expect(CONTAINER_CATEGORIES).toContain(container.category);
      expect(Boolean(container.merchandise)).toBe(container.state === 'PLEIN');
    });
  });

  it('ont pour expéditeur le client du booking et un destinataire différent de l’expéditeur', () => {
    data.containers.forEach((container) => {
      expect(container.client_ref).toBe(bookings.get(container.booking_ref).client_ref);
      if (container.consignee_ref) expect(container.consignee_ref).not.toBe(container.client_ref);
    });
    expect(data.containers.some((c) => c.consignee_ref)).toBe(true);
  });

  it('ont un historique qui alterne IN (rang impair) / OUT (rang pair), dans l’ordre du temps, jamais dans le futur', () => {
    data.containers.forEach((container) => {
      const active = movementsOf(container.ref).filter((m) => !m.cancelled_at);
      active.forEach((movement, index) => {
        expect(movement.seq).toBe(index + 1);
        expect(movement.movement_type).toBe(index % 2 === 0 ? 'IN' : 'OUT');
        if (index > 0) expect(time(movement.movement_datetime)).toBeGreaterThan(time(active[index - 1].movement_datetime));
        expect(time(movement.movement_datetime)).toBeLessThanOrEqual(time(NOW));
      });
      expect(active[0].movement_type).toBe('IN');
      expect(container.arrival_datetime).toBe(active[0].movement_datetime);
    });
  });

  it('ont un statut identique à celui que produirait le cycle de vie (recordOut / recordIn / markTreated / annulation)', () => {
    data.containers.forEach((container) => {
      const active = movementsOf(container.ref).filter((m) => !m.cancelled_at);
      const last = active[active.length - 1];
      const outs = active.filter((m) => m.movement_type === 'OUT');
      expect(container.last_movement_type).toBe(last.movement_type);
      expect(container.is_processed).toBe(container.status === 'traite');
      if (container.status === 'traite') expect(last.movement_type).toBe('OUT');
      if (!outs.length) {
        expect(container.status).toBe('en_attente');
        expect(container.departure_datetime).toBeNull();
      } else {
        expect(['en_cours', 'traite']).toContain(container.status);
        expect(container.departure_datetime).toBe(outs[outs.length - 1].movement_datetime);
      }
    });
    ['en_attente', 'en_cours', 'traite'].forEach((status) => expect(data.containers.some((c) => c.status === status)).toBe(true));
  });

  it('arrivent pendant la validité de leur booking', () => {
    data.containers.forEach((container) => {
      const booking = bookings.get(container.booking_ref);
      expect(doualaDay(container.arrival_datetime) >= booking.start_date).toBe(true);
      expect(doualaDay(container.arrival_datetime) <= booking.end_date || doualaDay(container.arrival_datetime) <= TODAY).toBe(true);
    });
  });
});

describe('sorties : véhicule, chauffeur et missions', () => {
  const outs = data.movements.filter((m) => m.movement_type === 'OUT');

  it('ont toutes un véhicule et un chauffeur, comme une sortie saisie dans l’application', () => {
    outs.forEach((movement) => {
      expect(movement.vehicle_ref).toBeTruthy();
      expect(movement.driver_ref).toBeTruthy();
      expect(movement.source).toBe('app');
    });
  });

  it('respectent le véhicule : pas de remorque seule, un porteur ne prend que des 20 pieds au plus', () => {
    outs.forEach((movement) => {
      const vehicle = vehicles.get(movement.vehicle_ref);
      if (vehicle.type === 'PORTEUR') expect(['20FT', '10FT']).toContain(containers.get(movement.container_ref).type);
    });
  });

  it('confient le véhicule à un chauffeur apte à la date de la sortie (statut, permis valide et adapté)', () => {
    outs.forEach((movement) => {
      const driver = drivers.get(movement.driver_ref);
      const vehicle = vehicles.get(movement.vehicle_ref);
      const day = doualaDay(movement.movement_datetime);
      expect(drivingRefusal(driverAt(driver, movement.movement_datetime), { vehicleType: vehicle.type, today: day })).toBeNull();
      expect(permitFitsVehicle(driver.permit_category, vehicle.type)).toBe(true);
    });
  });

  it('ont une mission chacune, sur le même véhicule et le même chauffeur, ouverte à l’heure de la sortie', () => {
    const missions = new Map(data.missions.map((m) => [m.movement_ref, m]));
    outs.forEach((movement) => {
      const mission = missions.get(movement.ref);
      expect(mission).toBeDefined();
      expect(mission.vehicle_ref).toBe(movement.vehicle_ref);
      expect(mission.driver_ref).toBe(movement.driver_ref);
      expect(mission.container_ref).toBe(movement.container_ref);
      expect(mission.started_at).toBe(movement.movement_datetime);
      if (mission.ended_at) expect(time(mission.ended_at)).toBeGreaterThanOrEqual(time(mission.started_at));
      expect(Boolean(mission.cancelled_at)).toBe(Boolean(movement.cancelled_at));
    });
    expect(data.missions).toHaveLength(outs.length);
  });

  it('ne mettent jamais un véhicule ni un chauffeur sur deux missions à la fois', () => {
    const end = (m) => time(m.cancelled_at ?? m.ended_at ?? NOW);
    const overlaps = (key) => {
      const groups = new Map();
      data.missions.forEach((m) => groups.set(m[key], [...(groups.get(m[key]) ?? []), m]));
      return [...groups.values()].some((list) =>
        list
          .sort((a, b) => time(a.started_at) - time(b.started_at))
          .some((m, i) => i > 0 && time(m.started_at) < end(list[i - 1]))
      );
    };
    expect(overlaps('vehicle_ref')).toBe(false);
    expect(overlaps('driver_ref')).toBe(false);
  });

  it('terminent la mission au retour sur le parc (recordIn) quand le conteneur revient', () => {
    data.containers.forEach((container) => {
      const active = movementsOf(container.ref).filter((m) => !m.cancelled_at);
      active.forEach((movement, index) => {
        if (movement.movement_type !== 'IN' || index === 0) return;
        const mission = data.missions.find((m) => m.movement_ref === active[index - 1].ref);
        expect(mission.ended_at).toBe(movement.movement_datetime);
      });
    });
  });

  it('ne laissent aucun véhicule en maintenance avec une mission après le début de sa maintenance', () => {
    data.vehicles
      .filter((v) => v.status === 'maintenance')
      .forEach((vehicle) => {
        data.missions
          .filter((m) => m.vehicle_ref === vehicle.ref && !m.cancelled_at)
          .forEach((mission) => expect(time(mission.ended_at)).toBeLessThanOrEqual(time(vehicle.maintenance_since)));
      });
  });

  it('incluent quelques sorties annulées (mouvement, mission et bon annulés ensemble)', () => {
    const cancelled = data.movements.filter((m) => m.cancelled_at);
    expect(cancelled.length).toBeGreaterThanOrEqual(2);
    cancelled.forEach((movement) => {
      expect(movement.movement_type).toBe('OUT');
      expect(movement.cancel_reason.trim().length).toBeGreaterThan(0);
      expect(movement.cancelled_by).toBe(ACTOR.id);
    });
  });
});

describe('bons de sortie', () => {
  const docs = new Map(data.exitDocuments.map((d) => [d.movement_ref, d]));

  it('existent pour chaque sortie, numérotés BS-AAAA-NNNNNN sans trou, dans l’ordre d’émission', () => {
    const outs = data.movements.filter((m) => m.movement_type === 'OUT');
    expect(data.exitDocuments).toHaveLength(outs.length);
    const byYear = new Map();
    [...data.exitDocuments]
      .sort((a, b) => time(a.issued_at) - time(b.issued_at))
      .forEach((doc) => {
        expect(doc.document_number).toMatch(DOCUMENT_NUMBER_PATTERN);
        expect(doc.verification_code).toMatch(VERIFICATION_CODE_PATTERN);
        const year = doc.document_number.slice(3, 7);
        expect(year).toBe(douala(doc.issued_at).slice(0, 4));
        const next = (byYear.get(year) ?? 0) + 1;
        expect(Number(doc.document_number.slice(8))).toBe(next);
        byYear.set(year, next);
      });
    expect(data.counters).toEqual([...byYear].map(([year, last]) => ({ year: Number(year), last_number: last })));
  });

  it('respectent les règles de saisie (contraintes de la base et validation Joi)', () => {
    data.exitDocuments.forEach((doc) => {
      expect(DESTINATION_TYPES).toContain(doc.destination_type);
      expect(EXIT_REASONS).toContain(doc.reason);
      expect(doc.destination_name.trim().length).toBeGreaterThan(0);
      expect(doc.notes.trim().length).toBeGreaterThanOrEqual(3);
      if (doc.reason === 'export') expect(doc.vessel_name).toBeTruthy();
      else expect([doc.vessel_name, doc.voyage_number]).toEqual([null, null]);
      if (doc.reason === 'autre') expect(doc.reason_note.trim().length).toBeGreaterThan(0);
      if (containers.get(doc.container_ref).state === 'PLEIN') expect(doc.seal_number).toBeTruthy();
      expect(doc.language).toBe('fr');
      expect(doc.issued_by).toBe(ACTOR.id);
    });
  });

  it('figent un instantané conforme à la fiche au moment de la sortie (containerExitService.buildSnapshot)', () => {
    data.movements
      .filter((m) => m.movement_type === 'OUT')
      .forEach((movement) => {
        const doc = docs.get(movement.ref);
        const container = containers.get(movement.container_ref);
        const booking = bookings.get(container.booking_ref);
        const vehicle = vehicles.get(movement.vehicle_ref);
        const driver = drivers.get(movement.driver_ref);
        const first = movementsOf(container.ref).find((m) => m.seq === 1 && !m.cancelled_at);
        const s = doc.snapshot;
        expect(doc.issued_at).toBe(movement.movement_datetime);
        expect(Boolean(doc.cancelled_at)).toBe(Boolean(movement.cancelled_at));
        expect(s.container).toEqual({
          number: container.container_number,
          type: container.type,
          state: container.state,
          category: container.category,
          merchandise: container.merchandise,
        });
        expect(s.booking).toEqual({ id: booking.ref, number: booking.booking_number, shipping_company: booking.shipping_company });
        expect(s.shipper.name).toBe(clients.get(container.client_ref).name);
        expect(s.consignee?.name ?? null).toBe(container.consignee_ref ? clients.get(container.consignee_ref).name : null);
        expect(s.vehicle).toEqual({ id: vehicle.ref, plate_number: vehicle.plate_number, trailer_plate_number: vehicle.trailer_plate_number, type: vehicle.type });
        expect(s.driver).toEqual({ id: driver.ref, name: `${driver.first_name} ${driver.last_name}`, phone: driver.phone, permit_number: driver.permit_number });
        expect(s.issuer).toEqual({ id: ACTOR.id, name: ACTOR.full_name });
        expect(s.arrived_at).toBe(first.movement_datetime);
        expect(s.exited_at).toBe(movement.movement_datetime);
      });
  });
});

describe('carburant', () => {
  const byVehicle = new Map();
  data.fuel.forEach((f) => byVehicle.set(f.vehicle_ref, [...(byVehicle.get(f.vehicle_ref) ?? []), f]));
  const ordered = (list) => [...list].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date) || a.mileage - b.mileage);

  it('respecte la saisie : quantité et montant positifs, plafonds, deux décimales, jamais dans le futur', () => {
    expect(data.fuel.length).toBeGreaterThan(200);
    data.fuel.forEach((f) => {
      expect(f.quantity_liters).toBeGreaterThan(0);
      expect(f.quantity_liters).toBeLessThanOrEqual(1000);
      expect(f.amount).toBeGreaterThan(0);
      expect(Math.round(f.quantity_liters * 100)).toBeCloseTo(f.quantity_liters * 100, 6);
      expect(Math.round(f.amount * 100)).toBeCloseTo(f.amount * 100, 6);
      expect(f.transaction_date <= TODAY).toBe(true);
      expect(Number.isInteger(f.mileage)).toBe(true);
      expect(f.station).toBeTruthy();
    });
  });

  it('a un compteur qui ne recule jamais (fuelModel.assertMileageInOrder)', () => {
    byVehicle.forEach((list) => {
      ordered(list).forEach((f, i, all) => {
        if (i > 0) expect(f.mileage).toBeGreaterThanOrEqual(all[i - 1].mileage);
      });
    });
  });

  // Verdicts de fuelModel (VERDICTS) : consommation comparée aux autres pleins du véhicule, prix du
  // litre comparé à la flotte sur les 90 jours précédents ; jamais à la transaction elle-même.
  const highConsumption = [];
  const highPrice = [];
  const all = ordered(data.fuel);
  byVehicle.forEach((list) => {
    const rows = ordered(list).map((f, i, arr) => ({ row: f, distance: i > 0 ? f.mileage - arr[i - 1].mileage : null }));
    rows.forEach(({ row, distance }) => {
      const others = rows.filter((o) => o.row !== row && o.distance > 0);
      if (!(distance > 0) || others.length < ANOMALY_MIN_SAMPLES) return;
      const reference = (others.reduce((s, o) => s + o.row.quantity_liters, 0) * 100) / others.reduce((s, o) => s + o.distance, 0);
      if ((row.quantity_liters * 100) / distance > CONSUMPTION_ANOMALY_RATIO * reference) highConsumption.push(row);
    });
  });
  all.forEach((row) => {
    const from = new Date(new Date(`${row.transaction_date}T00:00:00Z`).getTime() - PRICE_REFERENCE_DAYS * 86400000).toISOString().slice(0, 10);
    const others = all.filter((o) => o !== row && o.transaction_date >= from && o.transaction_date <= row.transaction_date);
    if (others.length < ANOMALY_MIN_SAMPLES) return;
    const reference = others.reduce((s, o) => s + o.amount, 0) / others.reduce((s, o) => s + o.quantity_liters, 0);
    if (row.amount / row.quantity_liters > PRICE_ANOMALY_RATIO * reference) highPrice.push(row);
  });

  it('a une consommation réaliste et quelques anomalies détectables par les règles de l’application', () => {
    expect(highConsumption.length).toBeGreaterThanOrEqual(2);
    expect(highPrice.length).toBeGreaterThanOrEqual(2);
    expect(highConsumption.length + highPrice.length).toBeLessThan(data.fuel.length * 0.03);
  });

  it('a au moins une anomalie de chaque sorte dans les 30 derniers jours (alerte du tableau de bord)', () => {
    const recent = (row) => row.transaction_date >= '2026-09-26';
    expect(highConsumption.some(recent)).toBe(true);
    expect(highPrice.some(recent)).toBe(true);
  });
});

describe('à toute heure', () => {
  // Le seed peut être lancé la nuit, au petit matin ou des mois plus tard : la photographie du jour reste juste.
  it.each(['2026-10-25T22:30:00Z', '2026-10-26T05:00:00Z', '2026-11-03T09:10:00Z', '2027-01-15T11:00:00Z'])('reste cohérent le %s', (instant) => {
    const set = generateDemoData({ now: new Date(instant), actor: ACTOR, reserved: RESERVED });
    const limit = time(instant);
    expect(set.vehicles.some((v) => v.status === 'en_mission')).toBe(true);
    expect(set.movements.every((m) => time(m.movement_datetime) <= limit)).toBe(true);
    expect(set.fuel.every((f) => f.quantity_liters > 0 && f.quantity_liters <= 1000 && f.transaction_date <= douala(limit).slice(0, 10))).toBe(true);
    expect(set.missions.every((m) => !m.ended_at || time(m.ended_at) <= limit)).toBe(true);
    ['en_attente', 'en_cours', 'traite'].forEach((status) => expect(set.containers.some((c) => c.status === status)).toBe(true));
    set.vehicles.forEach((vehicle) => {
      const open = set.missions.filter((m) => m.vehicle_ref === vehicle.ref && !m.ended_at && !m.cancelled_at).length;
      expect(vehicle.status === 'en_mission').toBe(open === 1);
    });
  });
});

describe('déterminisme', () => {
  it('produit le même jeu pour les mêmes paramètres (hors codes de vérification, aléatoires et secrets)', () => {
    const again = generateDemoData({ now: NOW, actor: ACTOR, reserved: RESERVED });
    const strip = (set) => ({ ...set, exitDocuments: set.exitDocuments.map(({ verification_code: _code, ...rest }) => rest) });
    expect(strip(again)).toEqual(strip(data));
  });

  it('laisse le statut effectif des chauffeurs cohérent avec effectiveStatus', () => {
    data.drivers.forEach((driver) => {
      const { status } = effectiveStatus(driver, TODAY);
      if (driver.permit_expiry < TODAY) expect(status).toBe('inactif');
    });
  });
});
