const {
  create,
  update,
  list,
  missions,
  assignDriver,
  unassignDriver,
  endMission,
  startMaintenance,
  endMaintenance,
  attachToTractor,
} = require('../vehicleValidation');
const { joiPrefs } = require('../joiMessages');
const { maxVehicleYear } = require('../../constants/vehicles');

// Mêmes options que le middleware validate.
const run = (schema, value) => schema.validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => result.error?.details.map((detail) => detail.message) ?? [];

describe('vehicleValidation.create', () => {
  it('normalizes the plate and accepts a complete vehicle', () => {
    const { error, value } = run(create, {
      plate_number: ' trsr lt-0018 ',
      trailer_plate_number: ' sr-ce 0122 ',
      type: 'TRACTEUR_SEMI',
      brand: ' Mercedes ',
      model: 'Actros',
      year: 2019,
      mileage: 250000,
      driver_id: 12,
    });

    expect(error).toBeUndefined();
    expect(value).toEqual({
      plate_number: 'TRSRLT0018',
      trailer_plate_number: 'SRCE0122',
      type: 'TRACTEUR_SEMI',
      brand: 'Mercedes',
      model: 'Actros',
      year: 2019,
      mileage: 250000,
      driver_id: 12,
    });
  });

  it('never takes a status: it follows the missions and the maintenance', () => {
    expect(run(create, { plate_number: 'TRSRLT0018', type: 'PORTEUR' }).value).not.toHaveProperty('status');
    expect(messages(run(create, { plate_number: 'TRSRLT0018', type: 'PORTEUR', status: 'disponible' }))).toEqual([
      'Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.',
    ]);
    expect(messages(run(update, { status: 'maintenance' }))).toEqual(['Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.']);
  });

  it('checks the semi-trailer plate like the tractor plate', () => {
    expect(messages(run(create, { plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', trailer_plate_number: 'SR/1' }))).toEqual([
      "L'immatriculation de la semi-remorque ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés).",
    ]);
    expect(run(update, { trailer_plate_number: null }).value).toEqual({ trailer_plate_number: null });
  });

  it('requires a plate and a type, with French messages', () => {
    expect(messages(run(create, {}))).toEqual(["L'immatriculation est requise.", 'Le type de véhicule est requis.']);
  });

  it.each([
    [{ plate_number: 'LT1' }, "L'immatriculation doit contenir au moins 4 lettres ou chiffres."],
    [{ plate_number: 'A'.repeat(51) }, "L'immatriculation ne doit pas dépasser 50 caractères."],
    [{ plate_number: 'LT/1234' }, "L'immatriculation ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés)."],
    [{ plate_number: '  ' }, "L'immatriculation est requise."],
  ])('rejects the plate %o', (plate, message) => {
    expect(messages(run(create, { type: 'PORTEUR', ...plate }))).toEqual([message]);
  });

  it('rejects an unknown type, and never creates a lone trailer (former type)', () => {
    expect(messages(run(create, { plate_number: 'TRSRLT0018', type: 'MOTO' }))).toEqual(['Le type de véhicule doit être « Tracteur + semi-remorque » (TRACTEUR_SEMI) ou « Camion porteur » (PORTEUR).']);
    expect(messages(run(create, { plate_number: 'TRSRLT0018', type: 'REMORQUE' }))).toEqual(['Le type de véhicule doit être « Tracteur + semi-remorque » (TRACTEUR_SEMI) ou « Camion porteur » (PORTEUR).']);
  });

  it('bounds the year from 1950 to next year', () => {
    const max = maxVehicleYear();
    const base = { plate_number: 'TRSRLT0018', type: 'PORTEUR' };

    expect(run(create, { ...base, year: max }).error).toBeUndefined();
    expect(messages(run(create, { ...base, year: max + 1 }))).toEqual([`L'année doit être comprise entre 1950 et ${max}.`]);
    expect(messages(run(create, { ...base, year: 1949 }))).toEqual([`L'année doit être comprise entre 1950 et ${max}.`]);
    expect(messages(run(create, { ...base, year: 2019.5 }))).toEqual(["L'année doit être un nombre entier."]);
  });

  it('rejects a negative, decimal or oversized mileage', () => {
    const base = { plate_number: 'TRSRLT0018', type: 'PORTEUR' };

    expect(messages(run(create, { ...base, mileage: -1 }))).toEqual(['Le kilométrage doit être positif ou nul.']);
    expect(messages(run(create, { ...base, mileage: 10.5 }))).toEqual(['Le kilométrage doit être un nombre entier.']);
    expect(messages(run(create, { ...base, mileage: 2147483648 }))).toEqual(['Le kilométrage ne doit pas dépasser 2147483647 km.']);
  });

  it('accepts empty optional fields', () => {
    const { error, value } = run(create, {
      plate_number: 'TRSRLT0018',
      type: 'PORTEUR',
      brand: '',
      model: null,
      year: null,
      mileage: null,
      driver_id: null,
    });

    expect(error).toBeUndefined();
    expect(value).toMatchObject({ brand: '', model: null, year: null, mileage: null, driver_id: null });
  });

  it('limits brand and model to 100 characters', () => {
    const base = { plate_number: 'TRSRLT0018', type: 'PORTEUR' };

    expect(messages(run(create, { ...base, brand: 'x'.repeat(101), model: 'y'.repeat(101) }))).toEqual([
      'La marque ne doit pas dépasser 100 caractères.',
      'Le modèle ne doit pas dépasser 100 caractères.',
    ]);
  });

  it('ignores fields that cannot be written (id, deleted_at…)', () => {
    const { value } = run(create, { plate_number: 'TRSRLT0018', type: 'PORTEUR', id: 1, deleted_at: '2026-01-01' });

    expect(value).not.toHaveProperty('id');
    expect(value).not.toHaveProperty('deleted_at');
  });
});

describe('vehicleValidation.update', () => {
  it('accepts a partial update', () => {
    const { error, value } = run(update, { mileage: 260000 });

    expect(error).toBeUndefined();
    expect(value).toEqual({ mileage: 260000 });
  });

  it('refuses an empty body', () => {
    expect(messages(run(update, {}))).toEqual(['Aucune modification à enregistrer.']);
    expect(messages(run(update, { id: 4 }))).toEqual(['Aucune modification à enregistrer.']);
  });

  it('keeps driver_id so that the model can explain how to change the driver', () => {
    expect(run(update, { driver_id: 12 }).value).toEqual({ driver_id: 12 });
  });
});

describe('vehicleValidation.list', () => {
  it('applies the default page and size (10 rows)', () => {
    expect(run(list, {}).value).toEqual({ page: 1, limit: 10 });
  });

  it('converts the query strings', () => {
    const { error, value } = run(list, {
      type: 'REMORQUE',
      status: 'en_mission',
      driver_id: '12',
      has_driver: 'false',
      search: '  lt-00 ',
      page: '2',
      limit: '50',
    });

    expect(error).toBeUndefined();
    expect(value).toEqual({ type: 'REMORQUE', status: 'en_mission', driver_id: 12, has_driver: false, search: 'lt-00', page: 2, limit: 50 });
  });

  it('rejects invalid filters with French messages', () => {
    expect(messages(run(list, { type: 'MOTO', limit: '101', search: 'x'.repeat(101), driver_id: 'abc' }))).toEqual([
      'Le type de véhicule doit être TRACTEUR_SEMI, PORTEUR ou REMORQUE.',
      "Le chauffeur doit être désigné par un identifiant valide.",
      'La recherche ne doit pas dépasser 100 caractères.',
      'Le nombre de lignes par page doit être compris entre 1 et 100.',
    ]);
  });

  it('ignores an empty search', () => {
    expect(run(list, { search: '' }).value).toEqual({ page: 1, limit: 10 });
  });
});

describe('vehicleValidation.missions', () => {
  it('paginates 10 missions by default, most recent first', () => {
    expect(run(missions, {}).value).toEqual({ page: 1, limit: 10, order: 'desc' });
    expect(run(missions, { order: 'asc' }).value).toEqual({ page: 1, limit: 10, order: 'asc' });
    expect(messages(run(missions, { order: 'hasard' }))).toEqual(["L'ordre doit être « desc » ou « asc »."]);
    expect(messages(run(missions, { page: '0' }))).toEqual(['La page doit être un entier supérieur ou égal à 1.']);
  });
});

describe('vehicleValidation.assignDriver', () => {
  it('requires a valid driver', () => {
    expect(run(assignDriver, { driver_id: '12' }).value).toEqual({ driver_id: 12 });
    expect(messages(run(assignDriver, {}))).toEqual(['Le chauffeur est requis.']);
    expect(messages(run(assignDriver, { driver_id: null }))).toEqual(['Le chauffeur est requis.']);
    expect(messages(run(assignDriver, { driver_id: -3 }))).toEqual(['Le chauffeur doit être désigné par un identifiant valide.']);
    expect(messages(run(assignDriver, { driver_id: 2147483648 }))).toEqual(['Le chauffeur doit être désigné par un identifiant valide.']);
  });

  it('accepts an optional note kept in the audit trail', () => {
    expect(run(assignDriver, { driver_id: 12, reason: '  Relève de nuit ' }).value).toEqual({ driver_id: 12, reason: 'Relève de nuit' });
    expect(messages(run(assignDriver, { driver_id: 12, reason: 'x'.repeat(501) }))).toEqual([
      'La note ne doit pas dépasser 500 caractères.',
    ]);
  });
});

describe('vehicleValidation.unassignDriver', () => {
  it('accepts an empty body or an optional note', () => {
    expect(run(unassignDriver, {}).error).toBeUndefined();
    expect(run(unassignDriver, { reason: 'Congé' }).value).toEqual({ reason: 'Congé' });
  });
});

describe('vehicleValidation — actions de statut', () => {
  it('ends the current mission, optionally designated, with an optional note', () => {
    expect(run(endMission, {}).error).toBeUndefined();
    expect(run(endMission, { mission_id: '7', reason: ' Retour au parc ' }).value).toEqual({ mission_id: 7, reason: 'Retour au parc' });
    expect(messages(run(endMission, { mission_id: 0 }))).toEqual(['La mission doit être désignée par un identifiant valide.']);
  });

  it('starts and ends a maintenance with an optional note', () => {
    expect(run(startMaintenance, { reason: 'Vidange' }).value).toEqual({ reason: 'Vidange' });
    expect(run(endMaintenance, {}).error).toBeUndefined();
  });

  it('requires the tractor that receives a former trailer', () => {
    expect(run(attachToTractor, { tractor_id: '4' }).value).toEqual({ tractor_id: 4 });
    expect(messages(run(attachToTractor, {}))).toEqual(['Le tracteur est requis.']);
    expect(messages(run(attachToTractor, { tractor_id: 'x' }))).toEqual(['Le tracteur doit être désigné par un identifiant valide.']);
  });
});
