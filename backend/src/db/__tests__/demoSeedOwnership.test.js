const { planOwnership } = require('../seeds/01_demo_data');

// Le seed de démonstration ne supprime que ses propres lignes : jamais les données réelles (import
// Excel, saisies), même rattachées par erreur à un véhicule ou un chauffeur de démonstration.

const keys = {
  clients: [
    { code: 'CLI0001', name: 'Moungo Agro-Export SARL' },
    { code: 'CLI0002', name: 'Cacao Sanaga Export SA' },
  ],
  drivers: ['LT-2012-697073'],
  vehicles: ['LT920MM'],
  bookings: ['263591710'],
};

const existing = {
  clients: [
    { id: 1, code: 'CLI0001', name: 'Moungo Agro-Export SARL' },
    { id: 2, code: 'CLI0007', name: 'cacao sanaga export sa' }, // même nom, code décalé : à nous
    { id: 3, code: 'CLI0051', name: 'PULLMAN' }, // import réel
  ],
  bookings: [
    { id: 10, booking_number: '263591710', client_id: 1 },
    { id: 11, booking_number: 'ZU1425001', client_id: 3 },
    { id: 12, booking_number: 'MANUEL-01', client_id: 2 }, // saisi sur un client de démo : part avec lui
  ],
  containers: [
    { id: 100, booking_id: 10, client_id: 1, consignee_client_id: null },
    { id: 101, booking_id: 11, client_id: 3, consignee_client_id: 1 }, // réel, destinataire de démo
    { id: 102, booking_id: 12, client_id: 2, consignee_client_id: null },
  ],
  drivers: [
    { id: 20, permit_number: 'LT-2012-697073' },
    { id: 21, permit_number: 'CM-REEL-001' },
  ],
  vehicles: [
    { id: 30, plate_number: 'LT920MM' },
    { id: 31, plate_number: 'TRSRLT0018' },
  ],
  missions: [
    { container_id: 100, vehicle_id: 30, driver_id: 20 },
    { container_id: 101, vehicle_id: 31, driver_id: null },
  ],
};

describe('planOwnership', () => {
  it('reconnaît les clients du catalogue par leur nom, et ce qui leur est rattaché', () => {
    const plan = planOwnership(existing, keys);
    expect(plan.clients).toEqual([1, 2]);
    expect(plan.bookings).toEqual([10, 12]);
    expect(plan.containers).toEqual([100, 102]);
  });

  it('ne touche jamais aux données réelles, et détache un conteneur réel d’un client de démo', () => {
    const plan = planOwnership(existing, keys);
    expect(plan.clients).not.toContain(3);
    expect(plan.bookings).not.toContain(11);
    expect(plan.containers).not.toContain(101);
    expect(plan.detachConsignee).toEqual([101]);
  });

  it('garde un véhicule ou un chauffeur de démo utilisé par une donnée réelle', () => {
    const used = {
      ...existing,
      missions: [...existing.missions, { container_id: 101, vehicle_id: 30, driver_id: 20 }],
    };
    const plan = planOwnership(used, keys);
    expect(plan.vehicles).toEqual([]);
    expect(plan.drivers).toEqual([]);
    expect(planOwnership(existing, keys).vehicles).toEqual([30]);
    expect(planOwnership(existing, keys).drivers).toEqual([20]);
  });
});
