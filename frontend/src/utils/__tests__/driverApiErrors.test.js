import { describe, expect, it } from 'vitest';
import { driverErrorField } from '../driverApiErrors';

// Messages réels du serveur (driverValidation, driverModel).
describe('driverErrorField', () => {
  it.each([
    ['Le prénom est requis.', 'first_name'],
    ['Le prénom doit contenir au moins 2 caractères.', 'first_name'],
    ['Le nom ne doit pas dépasser 100 caractères.', 'last_name'],
    ['Le numéro de téléphone ne doit pas dépasser 30 caractères.', 'phone'],
    ['Numéro de téléphone invalide : "12". Formats acceptés : +237 699 00 11 22.', 'phone'],
    ["L'adresse e-mail n'est pas valide.", 'email'],
    ['Le numéro de permis « CM-PL-000001 » est déjà attribué à Paul Essomba.', 'permit_number'],
    ['Numéro de permis invalide : « AB ». Il doit contenir 3 à 50 caractères.', 'permit_number'],
    ['Le numéro de permis est obligatoire.', 'permit_number'],
    ['Catégorie de permis invalide : « F ». Valeurs acceptées : A, B, C, D, E.', 'permit_category'],
    ['La catégorie du permis doit être A, B, C, D ou E.', 'permit_category'],
    ["Date d'expiration invalide : « 2027-02-29 ». Format attendu : AAAA-MM-JJ.", 'permit_expiry'],
    ["La date d'expiration du permis est requise.", 'permit_expiry'],
    ["Ce permis est déjà expiré (le 13/10/2026) : saisissez la date d'expiration du permis en cours de validité.", 'permit_expiry'],
    ['Le permis de Jean Mbarga (catégorie D) ne permet pas de conduire un tracteur + semi-remorque : catégorie E exigée.', 'permit_category'],
  ])('places « %s » under %s', (message, field) => {
    expect(driverErrorField(message)).toBe(field);
  });

  it('keeps a general or multi-field message at the top of the form', () => {
    expect(driverErrorField('Aucune modification à enregistrer.')).toBeNull();
    expect(driverErrorField('Le prénom est requis. Le nom est requis.')).toBeNull();
    expect(driverErrorField('Impossible de joindre le serveur.')).toBeNull();
    // Plus de champ « Statut » : un refus de statut reste en haut.
    expect(driverErrorField('Le statut se change depuis la fiche du chauffeur.')).toBeNull();
    expect(driverErrorField('')).toBeNull();
  });
});
