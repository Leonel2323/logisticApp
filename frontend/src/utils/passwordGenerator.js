import { MIN_PASSWORD_LENGTH } from './passwordStrength';

// Sans caractères ambigus à la lecture ou à la dictée (0/O, 1/l/I) ni guillemets ou espaces.
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!#$%&*+-=?@_';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

// Entier uniforme dans [0, max) tiré par crypto (rejet pour éviter le biais du modulo).
function randomIndex(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

const pick = (alphabet) => alphabet[randomIndex(alphabet.length)];

/**
 * Mot de passe temporaire robuste, généré dans le navigateur (jamais par le serveur) :
 * au moins une minuscule, une majuscule, un chiffre et un symbole, ordre mélangé.
 * @param {number} [length=16] - 12 au minimum (règle du serveur)
 */
export function generateTemporaryPassword(length = 16) {
  const size = Math.max(length, MIN_PASSWORD_LENGTH);
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < size) chars.push(pick(ALL));

  // Mélange de Fisher-Yates.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
