const { ids } = require('../notificationValidation');
const { joiPrefs } = require('../joiMessages');

const run = (value) => ids.validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => result.error?.details.map((detail) => detail.message) ?? [];

describe('notificationValidation.ids', () => {
  it('accepts the identifiers produced by the server, duplicates removed', () => {
    const value = { ids: ['booking_retard:groupe:3f9a1c2e', 'compte:75:mot_de_passe', 'permis_expire:12:2026-10-03', 'compte:75:mot_de_passe'] };

    expect(run(value)).toEqual({ value: { ids: ['booking_retard:groupe:3f9a1c2e', 'compte:75:mot_de_passe', 'permis_expire:12:2026-10-03'] } });
  });

  it.each([
    [{}, 'La liste des notifications est requise.'],
    [{ ids: [] }, 'Indiquez au moins une notification.'],
    [{ ids: 'a:1' }, 'La liste des notifications doit être un tableau.'],
    [{ ids: ['Pas un id'] }, 'Identifiant de notification invalide.'],
    [{ ids: ['a:1; DROP TABLE users'] }, 'Identifiant de notification invalide.'],
    [{ ids: [42] }, 'Identifiant de notification invalide.'],
    [{ ids: [`a:${'x'.repeat(200)}`] }, 'Identifiant de notification invalide.'],
    [{ ids: Array.from({ length: 101 }, (_, i) => `a:${i}`) }, 'Au plus 100 notifications à la fois.'],
  ])('rejects %j', (value, message) => {
    expect(messages(run(value))).toEqual([message]);
  });
});

describe('notificationValidation.ids — longueur de la colonne', () => {
  it('rejects an id longer than the column, even with a valid format, with one message', () => {
    expect(messages(run({ ids: [`${'a'.repeat(250)}:1`] }))).toEqual(['Identifiant de notification invalide.']);
  });
});
