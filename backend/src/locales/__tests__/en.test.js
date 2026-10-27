const fs = require('fs');
const path = require('path');
const { EXACT, PATTERNS } = require('../en');
const { translateMessage } = require('../../utils/translate');

// Code du serveur (sans les tests, les migrations ni le catalogue lui-même).
function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return ['__tests__', 'locales', 'migrations'].includes(entry.name) ? [] : sources(full);
    return entry.name.endsWith('.js') ? [fs.readFileSync(full, 'utf8')] : [];
  });
}
// Les apostrophes échappées dans le code (d\'abord) ne changent pas le message.
const CODE = sources(path.join(__dirname, '../..')).join('\n').replace(/\\'/g, "'").replace(/\\"/g, '"');

describe('English catalogue of the server messages', () => {
  it('translates every message into a real sentence', () => {
    Object.entries(EXACT).forEach(([french, english]) => {
      expect({ french, ok: typeof english === 'string' && english.trim().length > 0 && english !== french }).toEqual({ french, ok: true });
    });
  });

  it('only keeps messages that still exist in the code (no dead entry after a rewording)', () => {
    const dead = Object.keys(EXACT).filter((french) => !CODE.includes(french));
    expect(dead).toEqual([]);
  });

  it('writes the English sentences with the same final punctuation as the French', () => {
    Object.entries(EXACT).forEach(([french, english]) => {
      expect({ french, ending: english.slice(-1) }).toEqual({ french, ending: french.slice(-1) });
    });
  });

  it('has no duplicated key and only compiled patterns', () => {
    expect(new Set(Object.keys(EXACT)).size).toBe(Object.keys(EXACT).length);
    PATTERNS.forEach(([pattern, make]) => {
      expect(pattern).toBeInstanceOf(RegExp);
      expect(typeof make).toBe('function');
    });
  });

  it('translates the messages built with a label (password, dates)', () => {
    expect(translateMessage('Le nouveau mot de passe est requis.', 'en')).toBe('The new password is required.');
    expect(translateMessage('Le mot de passe temporaire est requis.', 'en')).toBe('The temporary password is required.');
    expect(translateMessage('Le nouveau mot de passe doit être une chaîne de caractères.', 'en')).toBe('The new password must be a string.');
    expect(translateMessage('La date de début doit être une date au format AAAA-MM-JJ.', 'en')).toBe('The start date must be a date in YYYY-MM-DD format.');
    expect(translateMessage('La date de fin doit être une date au format AAAA-MM-JJ.', 'en')).toBe('The end date must be a date in YYYY-MM-DD format.');
    expect(translateMessage('La date de fin est requise.', 'en')).toBe('The end date is required.');
  });

  it('translates the refusals of a driver at the exit of a container (out of service, permit)', () => {
    const { drivingRefusal } = require('../../utils/driverEligibility');
    const today = '2026-10-14';
    const driver = { first_name: 'Paul', last_name: 'Ngono', status: 'actif', permit_category: 'E', permit_expiry: '2030-01-01' };
    const english = (overrides, vehicleType = 'TRACTEUR_SEMI') =>
      translateMessage(drivingRefusal({ ...driver, ...overrides }, { vehicleType, context: 'exit', today }), 'en');

    expect(english({ status: 'inactif', status_reason: 'mise_a_pied' })).toBe('Driver Paul Ngono is out of service (Lay-off): choose a driver in service.');
    expect(english({ status: 'inactif', status_reason: 'indisponibilite' })).toBe(
      'Driver Paul Ngono is out of service (Temporarily unavailable): choose a driver in service.'
    );
    expect(english({ permit_expiry: '2026-10-13' })).toBe('The licence of Paul Ngono expired on 13/10/2026: this driver is out of service until the licence is renewed.');
    expect(english({ permit_category: 'C' })).toBe('The licence of Paul Ngono (category C) does not allow driving a tractor + semi-trailer: category E required.');
    expect(english({ permit_category: 'B' }, 'PORTEUR')).toBe('The licence of Paul Ngono (category B) does not allow driving a rigid truck: category C, D or E required.');
    expect(english({ permit_category: null }, 'PORTEUR')).toBe('The licence category of Paul Ngono is not filled in: complete the record before entrusting them with a rigid truck.');
  });
});
