const crypto = require('crypto');

// Jeton d'un lien de partage et code de vérification d'un bon de sortie.
// Le jeton (256 bits) n'est montré qu'une fois ; seule son empreinte SHA-256 est gardée. Ce n'est
// pas un mot de passe : il est aléatoire et long, un hachage rapide suffit (pas de bcrypt).

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans O/0/I/1 : lisible sur un papier
const CODE_LENGTH = 12;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const generateToken = () => crypto.randomBytes(32).toString('base64url');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/** Un jeton mal formé n'atteint jamais la base. */
const isWellFormedToken = (token) => typeof token === 'string' && TOKEN_PATTERN.test(token);

function generateVerificationCode() {
  // 32 symboles : 256 est un multiple de 32, donc aucun biais en prenant l'octet modulo 32.
  const bytes = crypto.randomBytes(CODE_LENGTH);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

/** Comparaison à temps constant (le code est un secret partagé via le QR). */
function sameCode(expected, given) {
  const a = Buffer.from(String(expected ?? ''));
  const b = Buffer.from(String(given ?? ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { generateToken, hashToken, isWellFormedToken, generateVerificationCode, sameCode, TOKEN_PATTERN };
