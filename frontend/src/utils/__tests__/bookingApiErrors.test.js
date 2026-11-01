import { describe, expect, it } from 'vitest';
import { bookingErrorField } from '../bookingApiErrors';

describe('bookingErrorField', () => {
  it.each([
    ['Le numéro de booking "BK1" est déjà utilisé.', 'booking_number'],
    ['La compagnie maritime est requise.', 'shipping_company'],
    ["Le client #999 n'existe pas.", 'client_id'],
    ['Impossible de changer le client de cette réservation : 1 dossier(s) de facturation non annulé(s) sont au nom d’un autre client.', 'client_id'],
    ['Cannot change the client of this booking: 1 billing file(s) not cancelled are in the name of another client.', 'client_id'],
    ['La date de début doit être une date valide.', 'start_date'],
    ['La date de fin doit être postérieure ou égale à la date de début.', 'end_date'],
  ])('places « %s » under %s', (message, field) => {
    expect(bookingErrorField(message)).toBe(field);
  });

  it.each([
    ['Cette valeur existe déjà.'],
    ['Le numéro de booking est requis. La compagnie maritime est requise.'],
    [''],
    [undefined],
  ])('keeps « %s » at the top of the form', (message) => {
    expect(bookingErrorField(message)).toBeNull();
  });
});
