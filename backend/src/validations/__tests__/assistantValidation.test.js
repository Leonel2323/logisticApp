// Question posée à l'assistant : ce qui arrive d'un copier-coller ne doit jamais faire planter la chaîne.
const { ask } = require('../assistantValidation');

const check = (question) => ask.validate({ question }, { abortEarly: false, stripUnknown: true });

describe('assistant — question', () => {
  it('removes invisible control characters (NUL from a PDF, terminal escapes), keeps line breaks and tabs', () => {
    expect(check('Combien de\u0000 bookings\u0007 ?\u001b').value.question).toBe('Combien de bookings ?');
    expect(check('Ligne 1\nLigne 2\tfin\r\nfin').value.question).toBe('Ligne 1\nLigne 2\tfin\r\nfin');
    expect(check('Combien\u007f ?').value.question).toBe('Combien ?');
  });

  it('refuses a question made only of control characters or spaces', () => {
    expect(check('\u0000\u0001  ').error.details[0].message).toBe('La question est obligatoire.');
  });

  it('keeps emoji, accents, Arabic script and non-breaking spaces', () => {
    expect(check('😀 Où est le conteneur ? كم').value.question).toBe('😀 Où est le conteneur ? كم');
    expect(check('Combien de bookings ?').value.question).toBe('Combien de bookings ?');
  });

  it('still limits the length to 500 characters (after cleaning)', () => {
    expect(check('a'.repeat(501)).error.details[0].message).toBe('La question ne doit pas dépasser 500 caractères.');
    expect(check(`${'a'.repeat(500)}\u0000`).error).toBeUndefined();
  });
});
