const { create, update, list, resetPassword } = require('../userValidation');
const { changePassword, login, updateProfile } = require('../authValidation');
const { joiPrefs, formatJoiError } = require('../joiMessages');

function check(schema, payload) {
  const { error, value } = schema.validate(payload, { ...joiPrefs, abortEarly: false, stripUnknown: true });
  return { value, error: error ? formatJoiError(error) : null };
}

const VALID = { full_name: 'Test Exemple', email: 'Nouveau@Example.com', role: 'operator', temporary_password: 'Temporaire-2026' };

describe('language', () => {
  it('is optional at creation and defaults to French', () => {
    const base = { full_name: 'Test Exemple', email: 'a@example.com', role: 'viewer', temporary_password: 'Temporaire-2026' };
    expect(check(create, base).value.language).toBe('fr');
    expect(check(create, { ...base, language: 'en' }).value.language).toBe('en');
  });

  it.each(['de', '', 'FR', 'english', 12, null])('refuses %j, in French', (value) => {
    const base = { full_name: 'Test Exemple', email: 'a@example.com', role: 'viewer', temporary_password: 'Temporaire-2026' };
    expect(check(create, { ...base, language: value }).error).toContain('La langue doit être fr (français) ou en (anglais).');
  });
});

describe('création d\'un compte', () => {
  it('accepts a valid account and normalises the email to lowercase', () => {
    expect(check(create, VALID)).toEqual({ error: null, value: { ...VALID, email: 'nouveau@example.com', can_import: false, language: 'fr' } });
  });

  it('requires the name, the email, a known role and a temporary password', () => {
    const { error } = check(create, {});
    expect(error).toContain('Le nom complet est requis.');
    expect(error).toContain("L'adresse e-mail est requise.");
    expect(error).toContain('Le rôle est requis.');
    expect(error).toContain('Le mot de passe temporaire est requis.');
  });

  it('only accepts the four roles', () => {
    expect(check(create, { ...VALID, role: 'superadmin' }).error).toBe('Le rôle doit être admin, supervisor, operator ou viewer.');
  });

  it('requires at least 12 characters for the temporary password', () => {
    expect(check(create, { ...VALID, temporary_password: 'court' }).error).toBe(
      'Le mot de passe temporaire doit contenir au moins 12 caractères.'
    );
  });

  it('refuses a password longer than 72 bytes (bcrypt would silently ignore the rest)', () => {
    // 30 caractères accentués = 60 octets : accepté ; 40 = 80 octets : refusé.
    expect(check(create, { ...VALID, temporary_password: 'é'.repeat(30) }).error).toBeNull();
    expect(check(create, { ...VALID, temporary_password: 'é'.repeat(40) }).error).toBe(
      'Le mot de passe temporaire ne doit pas dépasser 72 octets.'
    );
  });

  it('never accepts must_change_password, is_active or a password hash from the client', () => {
    const { value } = check(create, { ...VALID, must_change_password: false, is_active: false, password_hash: 'x' });
    expect(value).not.toHaveProperty('must_change_password');
    expect(value).not.toHaveProperty('is_active');
    expect(value).not.toHaveProperty('password_hash');
  });
});

describe('modification d\'un compte', () => {
  it('accepts a partial update of name, role, delegation and status', () => {
    expect(check(update, { role: 'viewer' }).error).toBeNull();
    expect(check(update, { is_active: false }).error).toBeNull();
    expect(check(update, { can_import: true }).error).toBeNull();
  });

  it('refuses an empty update', () => {
    expect(check(update, {}).error).toBe('Indiquez au moins un champ à modifier.');
  });

  it('lets an admin correct the email (trimmed, lowercase, strict format) but never the password', () => {
    const { value } = check(update, { full_name: 'Autre Nom', email: ' Autre@Example.com ', temporary_password: 'Temporaire-2026' });
    expect(value).toEqual({ full_name: 'Autre Nom', email: 'autre@example.com' });
    expect(check(update, { email: 'pas-un-email' }).error).toBe("L'adresse e-mail n'est pas valide.");
    expect(check(update, { email: '' }).error).toBe("L'adresse e-mail est requise.");
  });
});

describe('liste des comptes', () => {
  it('filters by role and status, with the default pagination', () => {
    expect(check(list, { role: 'viewer', is_active: 'true' }).value).toEqual({ role: 'viewer', is_active: true, page: 1, limit: 10 });
  });

  it('searches a name or an e-mail (trimmed), and filters the temporary passwords', () => {
    expect(check(list, { search: '  awa ', must_change_password: 'true' }).value).toEqual({
      search: 'awa',
      must_change_password: true,
      page: 1,
      limit: 10,
    });
    expect(check(list, { search: '' }).value).toEqual({ page: 1, limit: 10 });
    expect(check(list, { search: 'x'.repeat(101) }).error).toBe('La recherche ne doit pas dépasser 100 caractères.');
  });
});

describe('mots de passe', () => {
  it('reset : a new temporary password of at least 12 characters', () => {
    expect(check(resetPassword, { temporary_password: 'Temporaire-2026' }).error).toBeNull();
    expect(check(resetPassword, {}).error).toBe('Le mot de passe temporaire est requis.');
  });

  it('change : requires the current password and a different new one', () => {
    expect(check(changePassword, { current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026' }).error).toBeNull();
    expect(check(changePassword, {}).error).toBe('Le mot de passe actuel est requis. Le nouveau mot de passe est requis.');
    expect(check(changePassword, { current_password: 'Meme-mot-2026!', new_password: 'Meme-mot-2026!' }).error).toBe(
      "Le nouveau mot de passe doit être différent de l'actuel."
    );
    expect(check(changePassword, { current_password: 'Ancien-mot-2026', new_password: 'court' }).error).toBe(
      'Le nouveau mot de passe doit contenir au moins 12 caractères.'
    );
  });

  it('login : normalises the email to lowercase (one account per address, whatever the case)', () => {
    expect(check(login, { email: 'Admin@Example.com', password: 'x' }).value.email).toBe('admin@example.com');
  });
});

describe('updateProfile (my profile)', () => {
  it('accepts the name, the language, or both', () => {
    expect(check(updateProfile, { full_name: 'Awa Ndiaye' }).error).toBeNull();
    expect(check(updateProfile, { language: 'en' }).error).toBeNull();
    expect(check(updateProfile, { full_name: 'Awa Ndiaye', language: 'fr' }).error).toBeNull();
  });

  it('refuses an empty change, in French', () => {
    expect(check(updateProfile, {}).error).toBe('Aucune modification à enregistrer.');
    // Un champ que l'utilisateur n'a pas le droit de changer ici n'est pas une modification.
    expect(check(updateProfile, { role: 'admin', is_active: true }).error).toBe('Aucune modification à enregistrer.');
  });

  it('lets a user change their own email only with the current password', () => {
    const ok = check(updateProfile, { email: ' Awa@Example.com ', current_password: 'Mon-mot-de-passe-2026' });
    expect(ok.error).toBeNull();
    expect(ok.value.email).toBe('awa@example.com');
    expect(check(updateProfile, { email: 'awa@example.com' }).error).toBe(
      "Le mot de passe actuel est requis pour changer d'adresse e-mail."
    );
    expect(check(updateProfile, { email: 'pas-un-email', current_password: 'x' }).error).toBe("L'adresse e-mail n'est pas valide.");
  });

  it('refuses an unknown language, in French', () => {
    expect(check(updateProfile, { language: 'de' }).error).toBe('La langue doit être fr (français) ou en (anglais).');
  });

  it('strips everything but the name and the language', () => {
    expect(check(updateProfile, { full_name: 'Awa Ndiaye', language: 'en', role: 'admin', can_import: true }).value).toEqual({
      full_name: 'Awa Ndiaye',
      language: 'en',
    });
  });
});
