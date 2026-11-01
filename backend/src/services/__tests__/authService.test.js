const { hashPassword, comparePassword, generateToken, verifyToken, passwordStamp, verifyPasswordOrDecoy } = require('../authService');

describe('authService', () => {
  describe('hashPassword / comparePassword', () => {
    it('hashes a password and verifies it against the hash', async () => {
      const hash = await hashPassword('password123');
      expect(hash).not.toBe('password123');
      await expect(comparePassword('password123', hash)).resolves.toBe(true);
    });

    it('rejects an incorrect password against the hash', async () => {
      const hash = await hashPassword('password123');
      await expect(comparePassword('wrongpassword', hash)).resolves.toBe(false);
    });
  });

  describe('generateToken / verifyToken', () => {
    const user = { id: 1, email: 'test@example.com', role: 'operator' };

    it('generates a token that encodes id, email and role', () => {
      const token = generateToken(user);
      const decoded = verifyToken(token);
      expect(decoded.id).toBe(user.id);
      expect(decoded.email).toBe(user.email);
      expect(decoded.role).toBe(user.role);
    });

    it('sets an expiration of exactly 7 days', () => {
      const token = generateToken(user);
      const decoded = verifyToken(token);
      expect(decoded.exp - decoded.iat).toBe(7 * 24 * 60 * 60);
    });

    it('throws when verifying an invalid token', () => {
      expect(() => verifyToken('not.a.valid.token')).toThrow();
    });

    it('carries a stamp of the password (never the hash itself), so a password change ends the older sessions', () => {
      const hash = '$2b$10$abcdefghijklmnopqrstuuJ1h0aZb9cJ6qK5tqWl3oQe4mNf7pXyS';
      const token = generateToken({ ...user, password_hash: hash });
      const decoded = verifyToken(token);

      expect(decoded.pv).toBe(passwordStamp(hash));
      expect(token).not.toContain(hash);
      expect(JSON.stringify(decoded)).not.toContain('abcdefghijklmnop');
      expect(decoded).not.toHaveProperty('password_hash');
    });

    it('omits the stamp when the hash is unknown', () => {
      expect(verifyToken(generateToken(user))).not.toHaveProperty('pv');
    });
  });

  describe('passwordStamp', () => {
    it('is stable for one hash and changes with the hash', () => {
      expect(passwordStamp('hash-1')).toBe(passwordStamp('hash-1'));
      expect(passwordStamp('hash-1')).not.toBe(passwordStamp('hash-2'));
      expect(passwordStamp('hash-1')).toMatch(/^[A-Za-z0-9_-]{16}$/);
    });

    it('is null without a hash', () => {
      expect(passwordStamp(undefined)).toBeNull();
      expect(passwordStamp(null)).toBeNull();
    });
  });

  describe('verifyPasswordOrDecoy', () => {
    it('checks a real hash', async () => {
      const hash = await hashPassword('password123');
      await expect(verifyPasswordOrDecoy('password123', hash)).resolves.toBe(true);
      await expect(verifyPasswordOrDecoy('wrong', hash)).resolves.toBe(false);
    });

    it('spends the same bcrypt work on an unknown account, and always refuses', async () => {
      await expect(verifyPasswordOrDecoy('password123', undefined)).resolves.toBe(false);
      await expect(verifyPasswordOrDecoy('password123', null)).resolves.toBe(false);
    });
  });
});
