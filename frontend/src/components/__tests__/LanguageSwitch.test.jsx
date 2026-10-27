import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import i18n, { setLanguage } from '../../i18n';
import { readStoredLanguage } from '../../i18n/languages';
import LanguageSwitch from '../LanguageSwitch';

const group = () => screen.getByRole('group', { name: 'Choix de la langue' });

describe('LanguageSwitch', () => {
  it('offers FR and EN, each named in its own language, the current one pressed', () => {
    render(<LanguageSwitch />);

    const french = within(group()).getByRole('button', { name: 'Français' });
    const english = within(group()).getByRole('button', { name: 'English' });
    expect(french).toHaveTextContent('FR');
    expect(english).toHaveTextContent('EN');
    expect(french).toHaveAttribute('aria-pressed', 'true');
    expect(english).toHaveAttribute('aria-pressed', 'false');
    // Chaque nom est prononcé dans sa langue par un lecteur d'écran.
    expect(french).toHaveAttribute('lang', 'fr');
    expect(english).toHaveAttribute('lang', 'en');
  });

  it('switches the interface at once and remembers the choice on this device', async () => {
    render(<LanguageSwitch />);

    await userEvent.click(within(group()).getByRole('button', { name: 'English' }));

    expect(i18n.language).toBe('en');
    expect(readStoredLanguage()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    // Le groupe lui-même est relu dans la nouvelle langue.
    expect(screen.getByRole('group', { name: 'Choose the language' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Français' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('follows a language changed elsewhere', async () => {
    render(<LanguageSwitch />);
    await setLanguage('en');

    expect(await screen.findByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('has targets of at least 44 px', () => {
    render(<LanguageSwitch />);

    within(group())
      .getAllByRole('button')
      .forEach((button) => {
        expect(button).toHaveClass('min-h-11');
        expect(button).toHaveClass('min-w-11');
      });
  });
});
