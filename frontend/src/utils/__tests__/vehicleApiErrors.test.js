import { describe, expect, it } from 'vitest';
import { vehicleErrorField } from '../vehicleApiErrors';

// Messages réels du serveur (vehicleValidation, vehicleModel).
describe('vehicleErrorField', () => {
  it.each([
    ["L'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule.", 'plate_number'],
    ["L'immatriculation doit contenir au moins 4 lettres ou chiffres.", 'plate_number'],
    ['Le type de véhicule doit être « Tracteur + semi-remorque » (TRACTEUR_SEMI) ou « Camion porteur » (PORTEUR).', 'type'],
    ['Type de véhicule invalide : choisissez « Tracteur + semi-remorque » ou « Camion porteur ».', 'type'],
    ["L'immatriculation de la semi-remorque est obligatoire pour un tracteur + semi-remorque.", 'trailer_plate_number'],
    ["L'immatriculation de semi-remorque « SRCE0122 » est déjà utilisée par un autre véhicule.", 'trailer_plate_number'],
    ["Un camion porteur n'a qu'une immatriculation : retirez celle de la semi-remorque.", 'trailer_plate_number'],
    ['Les immatriculations du tracteur et de la semi-remorque doivent être différentes.', 'trailer_plate_number'],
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
    // Le statut n'est plus un champ : il suit les missions et la maintenance.
    expect(vehicleErrorField('Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.')).toBeNull();
  });
});
