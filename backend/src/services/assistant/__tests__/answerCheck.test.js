const { checkAnswer } = require('../answerCheck');
const { TokenMap } = require('../tokenMap');

function setup() {
  const tm = new TokenMap();
  tm.entity('CLIENT', 308, 'Hauts Plateaux Agro SARL');
  tm.value('M', 35400);
  return tm;
}

describe('checkAnswer', () => {
  it('accepts a text whose only figures are tokens', () => {
    expect(checkAnswer('[CLIENT_1] doit [M1].', { tm: setup(), question: 'Combien doit [CLIENT_1] ?' })).toEqual({ ok: true });
  });

  it('rejects a figure written by the model', () => {
    expect(checkAnswer('[CLIENT_1] doit 35 400 FCFA.', { tm: setup(), question: 'Combien doit [CLIENT_1] ?' })).toEqual({
      ok: false,
      reason: 'chiffre_invente',
    });
  });

  it('accepts a figure that comes from the question itself', () => {
    const question = 'Quels permis expirent dans les 30 prochains jours ?';
    expect(checkAnswer('Aucun permis n’expire dans les 30 prochains jours.', { tm: setup(), question })).toEqual({ ok: true });
    expect(checkAnswer('Aucun permis n’expire dans les 31 prochains jours.', { tm: setup(), question }).ok).toBe(false);
  });

  it('accepts a figure that is part of a clear value already sent to the model (container type)', () => {
    const context = { tm: setup(), question: 'Combien de conteneurs ?', sent: '{"par_type":{"40HC":"[N1]"}}' };
    expect(checkAnswer('Les conteneurs 40HC sont les plus nombreux.', context)).toEqual({ ok: true });
    expect(checkAnswer('Il y en a 12.', context).ok).toBe(false);
  });

  it('rejects an unknown or malformed token', () => {
    expect(checkAnswer('[CLIENT_9] doit [M1].', { tm: setup(), question: '' })).toEqual({ ok: false, reason: 'jeton_inconnu' });
    expect(checkAnswer('[CLIENT 1] doit [M1].', { tm: setup(), question: '' })).toEqual({ ok: false, reason: 'jeton_invalide' });
  });

  it('rejects an empty or too long text', () => {
    expect(checkAnswer('   ', { tm: setup(), question: '' })).toEqual({ ok: false, reason: 'vide' });
    expect(checkAnswer('a'.repeat(2001), { tm: setup(), question: '' })).toEqual({ ok: false, reason: 'trop_long' });
    expect(checkAnswer(undefined, { tm: setup(), question: '' })).toEqual({ ok: false, reason: 'vide' });
  });
});
