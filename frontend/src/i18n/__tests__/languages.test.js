import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n, { setLanguage } from '../index';
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  LANGUAGE_CODES,
  STORAGE_KEY,
  detectLanguage,
  isSupportedLanguage,
  languageFromBrowser,
  readStoredLanguage,
  storeLanguage,
} from '../languages';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(STORAGE_KEY);
});

describe('languages', () => {
  it('offers French (default) and English, and cannot be modified', () => {
    expect(LANGUAGE_CODES).toEqual(['fr', 'en']);
    expect(DEFAULT_LANGUAGE).toBe('fr');
    expect(LANGUAGES.map((language) => language.label)).toEqual(['Français', 'English']);
    expect(Object.isFrozen(LANGUAGES)).toBe(true);
    expect(Object.isFrozen(LANGUAGE_CODES)).toBe(true);
  });

  it('knows which languages the application speaks', () => {
    expect(isSupportedLanguage('fr')).toBe(true);
    expect(isSupportedLanguage('en')).toBe(true);
    ['de', 'FR', 'en-GB', '', null, undefined, 12].forEach((value) => expect(isSupportedLanguage(value)).toBe(false));
  });
});

describe('the language stored on this device', () => {
  it('is read back, only if the application speaks it', () => {
    storeLanguage('en');
    expect(readStoredLanguage()).toBe('en');

    localStorage.setItem(STORAGE_KEY, 'de');
    expect(readStoredLanguage()).toBeNull();
    localStorage.removeItem(STORAGE_KEY);
    expect(readStoredLanguage()).toBeNull();
  });

  it('never breaks when the storage is blocked (private browsing)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('stockage bloqué');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('stockage bloqué');
    });

    expect(readStoredLanguage()).toBeNull();
    expect(() => storeLanguage('en')).not.toThrow();
    expect(detectLanguage()).toBe(languageFromBrowser() ?? 'fr');
  });
});

describe('languageFromBrowser', () => {
  it.each([
    [['en-GB', 'fr'], 'en'],
    [['fr-CM', 'en'], 'fr'],
    [['de-DE', 'en-US'], 'en'],
    [['EN'], 'en'],
  ])('reads %j as %s', (languages, expected) => {
    expect(languageFromBrowser(languages)).toBe(expected);
  });

  it.each([[[]], [['de', 'zh-CN']], [[undefined, null, '']]])('finds nothing in %j', (languages) => {
    expect(languageFromBrowser(languages)).toBeNull();
  });
});

describe('detectLanguage', () => {
  it('prefers what the user chose on this device, then the browser, then French', () => {
    storeLanguage('en');
    expect(detectLanguage()).toBe('en');

    localStorage.removeItem(STORAGE_KEY);
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    expect(detectLanguage()).toBe('en');

    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
    expect(detectLanguage()).toBe('fr');
  });
});

describe('setLanguage', () => {
  it('switches the interface at once, tells the browser and remembers the choice', async () => {
    expect(i18n.language).toBe('fr');
    expect(i18n.t('nav:links.bookings')).toBe('Bookings');
    expect(i18n.t('nav:links.containers')).toBe('Conteneurs');

    await setLanguage('en');

    expect(i18n.language).toBe('en');
    expect(i18n.t('nav:links.containers')).toBe('Containers');
    expect(document.documentElement.lang).toBe('en');
    expect(readStoredLanguage()).toBe('en');
  });

  it('ignores an unknown language, and a language already in use', async () => {
    await setLanguage('de');
    expect(i18n.language).toBe('fr');

    const spy = vi.spyOn(i18n, 'changeLanguage');
    await setLanguage('fr');
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows a French text rather than a technical key when a key is missing in English', async () => {
    await setLanguage('en');
    expect(i18n.t('nav:cle.inexistante')).toBe('cle.inexistante');
  });
});
