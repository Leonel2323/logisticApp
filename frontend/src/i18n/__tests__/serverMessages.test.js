import { describe, expect, it } from 'vitest';
import { setLanguage } from '../index';
import { matchesServerMessage } from '../serverMessages';

const KEY = 'auth:serverMessages.wrongCurrentPassword';

describe('matchesServerMessage', () => {
  it('recognises the refusal in each language, whatever the language of the screen', async () => {
    expect(matchesServerMessage('Le mot de passe actuel est incorrect.', KEY)).toBe(true);
    expect(matchesServerMessage('The current password is incorrect.', KEY)).toBe(true);

    await setLanguage('en');
    expect(matchesServerMessage('Le mot de passe actuel est incorrect.', KEY)).toBe(true);
    expect(matchesServerMessage('The current password is incorrect.', KEY)).toBe(true);
  });

  it('does not take another message for it', () => {
    expect(matchesServerMessage('Le mot de passe est requis.', KEY)).toBe(false);
    expect(matchesServerMessage('', KEY)).toBe(false);
    [undefined, null, 12, {}].forEach((value) => expect(matchesServerMessage(value, KEY)).toBe(false));
  });

  it('stays in step with the server catalogue (the English message is the one the server sends)', () => {
    // backend/src/locales/en.js traduit « Le mot de passe actuel est incorrect. » exactement ainsi.
    expect(matchesServerMessage('The current password is incorrect.', KEY)).toBe(true);
  });
});
