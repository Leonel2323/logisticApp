const { quickQuestionsFor, runQuick } = require('../quickQuestions');

const user = (role) => ({ id: 1, role, is_active: true, can_import: false });
const plain = (text) => text.replace(/[  ]/g, ' ');

const ROUTES = {
  '/dashboard/operations': {
    bookings: { par_statut: { retard: 3 }, conteneurs_en_retard: 4 },
    containers: { par_statut: { en_cours: 1 }, sur_parc: { total: 29, sejour_moyen_jours: 12.4 } },
    facturation: { reste_a_encaisser: 35400, debiteurs: { count: 1 } },
  },
  '/dashboard/operations/alerts': {
    total: 6,
    alerts: [
      { key: 'bookings_en_retard', count: 3 },
      { key: 'sorties_a_finaliser', count: 2 },
      { key: 'bookings_echeance_proche', count: 1 },
      { key: 'factures_impayees', count: 0 },
    ],
  },
  '/drivers/stats': { expiring_permits: 2, expired_permits: 1, expiring_days: 30 },
};
const call = jest.fn(async (path) => ROUTES[path]);

beforeEach(() => call.mockClear());

describe('questions rapides (sans le modèle)', () => {
  it('lists the questions the account may ask', () => {
    expect(quickQuestionsFor(user('viewer')).map((q) => q.key)).toEqual(['alertes', 'retards', 'parc', 'sorties', 'permis', 'encaisser']);
    expect(quickQuestionsFor({ ...user('admin'), is_active: false })).toEqual([]);
  });

  it.each([
    ['alertes', 'fr', '6 alertes ouvertes : bookings en retard (3), sorties à finaliser (2), bookings à échéance proche (1).'],
    ['retards', 'fr', '3 bookings en retard, avec 4 conteneurs encore à enlever.'],
    ['parc', 'fr', '29 conteneurs sur le parc, pour un séjour moyen de 12,4 jours.'],
    ['sorties', 'fr', '1 conteneur sorti attend d’être traité.'],
    ['permis', 'fr', '2 permis expirent dans les 30 jours ; 1 est déjà expiré.'],
    ['encaisser', 'fr', '35 400 FCFA restent à encaisser, chez 1 client.'],
    ['retards', 'en', '3 late bookings, with 4 containers still to collect.'],
    ['encaisser', 'en', '35,400 FCFA still to collect, from 1 client.'],
  ])('%s (%s)', async (key, lang, expected) => {
    const answer = await runQuick(key, { user: user('admin'), call, lang });
    expect(plain(answer.text)).toBe(expected);
    expect(answer.sources.length).toBeGreaterThan(0);
    expect(answer.data_as_of).toEqual(expect.any(String));
  });

  it('refuses an unknown key or one the account may not ask', async () => {
    await expect(runQuick('caisse', { user: user('admin'), call, lang: 'fr' })).rejects.toMatchObject({ status: 404 });
    await expect(runQuick('parc', { user: { ...user('admin'), is_active: false }, call, lang: 'fr' })).rejects.toMatchObject({ status: 404 });
    expect(call).not.toHaveBeenCalled();
  });

  it('says the figure is unavailable when the block is not readable', async () => {
    const answer = await runQuick('encaisser', { user: user('admin'), call: async () => ({}), lang: 'fr' });
    expect(answer.text).toBe('Cette information n’est pas disponible pour votre compte.');
  });
});
