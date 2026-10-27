const { drivingRefusal, REASON_LABELS, VEHICLE_TYPE_PHRASES } = require('../driverEligibility');
const { DRIVER_STATUS_REASONS, AUTO_STATUS_REASON } = require('../../constants/drivers');
const { VEHICLE_TYPES } = require('../../constants/vehicles');

const TODAY = '2026-10-14';
const DRIVER = Object.freeze({
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  status: 'actif',
  status_reason: null,
  permit_category: 'E',
  permit_expiry: '2027-06-30',
});
const refusal = (overrides, options = {}) => drivingRefusal({ ...DRIVER, ...overrides }, { today: TODAY, ...options });

describe('drivingRefusal', () => {
  it('lets an active driver with a valid permit drive any vehicle his category allows', () => {
    expect(refusal({}, { vehicleType: 'TRACTEUR_SEMI' })).toBeNull();
    expect(refusal({ permit_category: 'C' }, { vehicleType: 'PORTEUR' })).toBeNull();
    expect(refusal({ permit_expiry: TODAY }, { vehicleType: 'PORTEUR' })).toBeNull();
    // Sans véhicule désigné, seul le statut compte.
    expect(refusal({ permit_category: 'B' })).toBeNull();
  });

  it('names the reason chosen by a manager, in the words of each screen', () => {
    expect(refusal({ status: 'inactif', status_reason: 'conge' })).toBe(
      'Jean Mbarga est hors service (Congé) : remettez-le en service avant de lui affecter un véhicule.'
    );
    expect(refusal({ status: 'inactif', status_reason: 'mise_a_pied' }, { context: 'exit' })).toBe(
      'Le chauffeur Jean Mbarga est hors service (Mise à pied) : choisissez un chauffeur en service.'
    );
  });

  it('says when the permit has expired: the driver is out of service until it is renewed', () => {
    expect(refusal({ permit_expiry: '2026-10-13' }, { vehicleType: 'PORTEUR' })).toBe(
      "Le permis de Jean Mbarga a expiré le 13/10/2026 : ce chauffeur est hors service jusqu'au renouvellement du permis."
    );
    expect(refusal({ permit_expiry: '2026-10-13' }, { context: 'exit' })).toContain('a expiré le 13/10/2026');
  });

  it('checks the status before the permit category', () => {
    expect(refusal({ status: 'inactif', status_reason: 'accident', permit_category: 'B' }, { vehicleType: 'TRACTEUR_SEMI' })).toContain('(Accident)');
  });

  it('refuses a permit category that does not allow this vehicle, saying which one is required', () => {
    expect(refusal({ permit_category: 'C' }, { vehicleType: 'TRACTEUR_SEMI' })).toBe(
      'Le permis de Jean Mbarga (catégorie C) ne permet pas de conduire un tracteur + semi-remorque : catégorie E exigée.'
    );
    expect(refusal({ permit_category: 'B' }, { vehicleType: 'PORTEUR' })).toBe(
      'Le permis de Jean Mbarga (catégorie B) ne permet pas de conduire un camion porteur : catégorie C, D ou E exigée.'
    );
  });

  it('asks to complete the record when the permit category is unknown', () => {
    expect(refusal({ permit_category: null }, { vehicleType: 'PORTEUR' })).toBe(
      "La catégorie du permis de Jean Mbarga n'est pas renseignée : complétez sa fiche avant de lui confier un camion porteur."
    );
  });

  it('can check the category alone (a driver already on the vehicle, a record being edited)', () => {
    expect(refusal({ status: 'inactif', status_reason: 'conge', permit_category: 'C' }, { vehicleType: 'TRACTEUR_SEMI', only: 'permit' })).toContain('catégorie E exigée');
    expect(refusal({ status: 'inactif', status_reason: 'conge' }, { vehicleType: 'TRACTEUR_SEMI', only: 'permit' })).toBeNull();
  });
});

describe('labels', () => {
  it('has a label for every reason, including the automatic one', () => {
    [...DRIVER_STATUS_REASONS, AUTO_STATUS_REASON].forEach((reason) => expect(REASON_LABELS[reason]).toEqual(expect.any(String)));
    expect(REASON_LABELS.indisponibilite).toBe('Indisponibilité temporaire');
  });

  it('has a phrase for every vehicle type that can be driven', () => {
    VEHICLE_TYPES.forEach((type) => expect(VEHICLE_TYPE_PHRASES[type]).toEqual(expect.any(String)));
  });
});
