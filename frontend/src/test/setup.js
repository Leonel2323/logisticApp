import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import i18n from '../i18n';
import { STORAGE_KEY } from '../i18n/languages';

// Les écrans sont testés en français (langue par défaut). Chaque test repart du français, quelle que
// soit la langue choisie par le test précédent ; les tests de langue changent la langue eux-mêmes.
beforeEach(async () => {
  await i18n.changeLanguage('fr');
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(STORAGE_KEY);
});
