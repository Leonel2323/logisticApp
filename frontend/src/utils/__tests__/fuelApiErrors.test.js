import { describe, expect, it } from 'vitest';
import { fuelErrorField } from '../fuelApiErrors';

describe('fuelErrorField', () => {
  it.each([
    ["Le véhicule #7 n'existe pas.", 'vehicle_id'],
    ['Le véhicule est requis.', 'vehicle_id'],
    ['La quantité ne peut pas dépasser 1 000 litres par transaction.', 'quantity_liters'],
    ['Le montant doit être supérieur à 0 FCFA.', 'amount'],
    [
      'Kilométrage incohérent : 152 300 km est inférieur au relevé du 05/10/2026 (152 800 km). Le compteur d’un véhicule ne peut pas reculer.',
      'mileage',
    ],
    ['Kilométrage incohérent : 152 300 km dépasse le relevé du 14/10/2026 (152 000 km), pourtant postérieur. Vérifiez la date ou le kilométrage.', 'mileage'],
    ['La station ne doit pas dépasser 100 caractères.', 'station'],
    ['La date de transaction ne peut pas être dans le futur.', 'transaction_date'],
  ])('places %j under %s', (message, field) => {
    expect(fuelErrorField(message)).toBe(field);
  });

  it('keeps general or ambiguous messages at the top of the form', () => {
    expect(fuelErrorField('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.')).toBeNull();
    expect(fuelErrorField('Le montant est requis. La quantité (en litres) est requise.')).toBeNull();
    expect(fuelErrorField('')).toBeNull();
    expect(fuelErrorField(undefined)).toBeNull();
  });
});
