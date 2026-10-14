import { describe, expect, it } from 'vitest';
import { vehicleErrorField } from '../vehicleApiErrors';

// Messages réels du serveur (vehicleValidation, vehicleModel).
describe('vehicleErrorField', () => {
  it.each([
    ["L'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule.", 'plate_number'],
    ["L'immatriculation doit contenir au moins 4 lettres ou chiffres.", 'plate_number'],
    ['Le type de véhicule doit être TRACTEUR, REMORQUE ou CAMION.', 'type'],
    ['Le statut doit être disponible, en_mission ou maintenance.', 'status'],
    ['La marque ne doit pas dépasser 100 caractères.', 'brand'],
    ['Le modèle ne doit pas dépasser 100 caractères.', 'model'],
    ["L'année doit être comprise entre 1950 et 2027.", 'year'],
    ['Le kilométrage doit être positif ou nul.', 'mileage'],
    ["Le chauffeur #12 n'existe pas.", 'driver_id'],
    ["Jean Mbarga conduit déjà le véhicule CMSRLT0001. Retirez-le de ce véhicule avant de l'affecter ici.", 'driver_id'],
    ["Ce chauffeur vient d'être affecté à un autre véhicule. Actualisez la page puis réessayez.", 'driver_id'],
  ])('places « %s » under %s', (message, field) => {
    expect(vehicleErrorField(message)).toBe(field);
  });

  it('keeps a general or multi-field message at the top of the form', () => {
    expect(vehicleErrorField('Aucune modification à enregistrer.')).toBeNull();
    expect(vehicleErrorField("L'immatriculation est requise. Le type de véhicule est requis.")).toBeNull();
    expect(vehicleErrorField('')).toBeNull();
  });
});
