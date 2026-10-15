const { buildFuelCsv, exportFileName } = require('../fuelExportService');

const TRANSACTION = {
  id: 31,
  vehicle_id: 7,
  quantity_liters: 120.5,
  amount: 99600,
  mileage: 152300,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  distance_km: 400,
  cost_per_liter: 826.56,
  cost_per_km: 249,
  consumption_l_per_100km: 30.13,
  vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR' },
  recorded_by: 'Awa Ndiaye',
  anomalies: [
    { code: 'consommation_elevee', message: 'Consommation de 30,13 L/100 km : 2,1 fois la moyenne de ce véhicule (14,3 L/100 km).' },
    { code: 'prix_litre_eleve', message: 'Prix du litre de 826,56 FCFA : 1,6 fois la moyenne de la flotte sur 90 jours (516 FCFA).' },
  ],
};

const lines = (csv) => csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);

describe('buildFuelCsv', () => {
  it('writes one line per transaction, French formats, without anomalies by default', () => {
    const [header, row] = lines(buildFuelCsv([TRANSACTION]));

    expect(header).toBe(
      'Date;Véhicule;Quantité (L);Montant (FCFA);Coût par litre (FCFA);Kilométrage (km);Distance (km);Coût par km (FCFA);Consommation (L/100 km);Station;Saisi par'
    );
    expect(row).toBe('12/10/2026;TRSRLT0018;120,5;99600;826,56;152300;400;249;30,13;Total Bonabéri;Awa Ndiaye');
  });

  it('adds the anomalies column for those allowed to see it', () => {
    const [header, row] = lines(buildFuelCsv([TRANSACTION], { withAnomalies: true }));

    expect(header.endsWith(';Anomalies')).toBe(true);
    expect(row.endsWith(';Surconsommation | Prix du litre élevé')).toBe(true);
  });

  it('leaves unknown values empty (first refuel, no station, deleted author)', () => {
    const [, row] = lines(
      buildFuelCsv([{ ...TRANSACTION, distance_km: null, cost_per_km: null, consumption_l_per_100km: null, station: null, recorded_by: null }])
    );

    expect(row).toBe('12/10/2026;TRSRLT0018;120,5;99600;826,56;152300;;;;;');
  });
});

describe('exportFileName', () => {
  it('names the file after the period when there is one', () => {
    expect(exportFileName({ date_from: '2026-04-01', date_to: '2026-04-30' })).toBe('carburant_2026-04-01_2026-04-30.csv');
    expect(exportFileName({ date_from: '2026-04-01' })).toBe('carburant_depuis_2026-04-01.csv');
    expect(exportFileName({ date_to: '2026-04-30' })).toBe('carburant_jusqu-au_2026-04-30.csv');
  });

  it("uses today's date in Douala otherwise", () => {
    expect(exportFileName({}, new Date('2026-10-15T23:30:00Z'))).toBe('carburant_2026-10-16.csv');
  });
});
