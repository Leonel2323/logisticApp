const { translateMessage } = require('../../utils/translate');

const en = (message) => translateMessage(message, 'en');

describe('English messages of billing (values kept)', () => {
  it('translates duplicates with their names', () => {
    expect(en('Le tiers « Trésor public » existe déjà.')).toBe('The third party « Trésor public » already exists.');
    expect(en('Le NIU M012345678901A est déjà attribué au client « SOCAMAR ».')).toBe(
      'Tax number M012345678901A is already assigned to client « SOCAMAR ».'
    );
    expect(en('Le NIU M012345678901A est déjà attribué au tiers « PAK ».')).toBe(
      'Tax number M012345678901A is already assigned to third party « PAK ».'
    );
    expect(en('Le libellé « Acconage » existe déjà.')).toBe('The item « Acconage » already exists.');
  });

  it('translates the setting rules with their dates', () => {
    expect(en("La date d'effet ne peut pas être antérieure à aujourd'hui (2026-11-02).")).toBe(
      'The effective date cannot be before today (2026-11-02).'
    );
    expect(en('La facturation a démarré le 2027-01-01 : sa date de démarrage ne change plus.')).toBe(
      'Billing started on 2027-01-01: its start date can no longer change.'
    );
    expect(en("La date d'effet est requise.")).toBe('The effective date is required.');
  });

  it('translates the legal identity labels', () => {
    expect(en('La raison sociale est requise.')).toBe('The company name is required.');
    expect(en('La mention de pied de facture ne doit pas dépasser 500 caractères.')).toBe(
      'The invoice footer note must not exceed 500 characters.'
    );
  });
});
