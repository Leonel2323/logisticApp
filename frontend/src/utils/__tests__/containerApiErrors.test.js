import { describe, expect, it } from 'vitest';
import { containerErrorField } from '../containerApiErrors';

describe('containerErrorField', () => {
  it.each([
    ['Le numéro de conteneur "MSCU1234567" est déjà utilisé.', 'container_number'],
    ['Le numéro de conteneur doit être alphanumérique.', 'container_number'],
    ['Le type doit être 40HC, 40FT, 20FT ou 10FT.', 'type'],
    ["L'état doit être PLEIN ou VIDE.", 'state'],
    ['La catégorie doit être standard, reefer, open_top, flat_rack ou conteneur_citerne.', 'category'],
    ["Le booking #10 n'existe pas.", 'booking_id'],
    ['Le booking est requis.', 'booking_id'],
    ["Le client #5 n'existe pas.", 'client_id'],
    ['merchandise ne doit pas dépasser 255 caractères.', 'merchandise'],
    ["La date d'arrivée doit être une date valide.", 'arrival_datetime'],
  ])('places « %s » under %s', (message, field) => {
    expect(containerErrorField(message)).toBe(field);
  });

  it('keeps a message about several fields at the top of the form', () => {
    expect(containerErrorField('Le numéro de conteneur est requis. Le type est requis.')).toBeNull();
  });

  it('keeps a general message at the top of the form', () => {
    expect(containerErrorField('Vous ne pouvez modifier que les conteneurs que vous avez créés et qui ne sont pas encore traités.')).toBeNull();
    expect(containerErrorField('Aucune modification à enregistrer.')).toBeNull();
    expect(containerErrorField('')).toBeNull();
    expect(containerErrorField(undefined)).toBeNull();
  });
});
