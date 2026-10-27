// Les composants de l'enveloppe et des garde-fous, dans les deux langues.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import AccessDenied from '../AccessDenied';
import ErrorBoundary from '../ErrorBoundary';
import Loader from '../Loader';
import PasswordInput from '../PasswordInput';
import PasswordStrength from '../PasswordStrength';
import SessionUnavailable from '../SessionUnavailable';

const { useAuth } = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

beforeEach(() => {
  useAuth.mockReturnValue({ user: { role: 'supervisor' } });
});

function Boom() {
  throw new Error('boum');
}

describe('AccessDenied', () => {
  it('speaks French, naming the role', () => {
    render(
      <MemoryRouter>
        <AccessDenied />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Accès refusé' })).toBeInTheDocument();
    expect(screen.getByText('Votre rôle (Superviseur) ne donne pas accès à cette page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour au tableau de bord' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Voir mes accès' })).toHaveAttribute('href', '/profil');
  });

  it('speaks English, with the role in English', async () => {
    await setLanguage('en');
    render(
      <MemoryRouter>
        <AccessDenied />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.getByText('Your role (Supervisor) does not give access to this page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View my access' })).toBeInTheDocument();
  });

  it('is redrawn when the language changes while it is displayed', async () => {
    render(
      <MemoryRouter>
        <AccessDenied />
      </MemoryRouter>
    );
    await setLanguage('en');

    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('shows the fallback in French, then in English', async () => {
    const { unmount } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Cette page a rencontré une erreur inattendue.');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument();
    unmount();

    await setLanguage('en');
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This page ran into an unexpected error.');
    expect(screen.getByText('Your data is not lost. Try again, or reload the page.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
  });

  it('still lets the user try again', async () => {
    let shouldFail = true;
    function Flaky() {
      if (shouldFail) throw new Error('boum');
      return <p>rétabli</p>;
    }
    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>
    );

    shouldFail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(screen.getByText('rétabli')).toBeInTheDocument();
  });
});

describe('SessionUnavailable', () => {
  it.each([
    ['fr', 'Serveur injoignable', 'Réessayer', 'Se déconnecter'],
    ['en', 'Server unreachable', 'Try again', 'Sign out'],
  ])('in %s', async (language, title, retry, logout) => {
    await setLanguage(language);
    render(<SessionUnavailable onRetry={() => {}} onLogout={() => {}} />);

    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: retry })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: logout })).toBeInTheDocument();
  });

  it('announces the new attempt in the language in use', async () => {
    await setLanguage('en');
    let release;
    render(<SessionUnavailable onRetry={() => new Promise((resolve) => (release = resolve))} onLogout={() => {}} />);

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('button', { name: 'Trying again…' })).toBeDisabled();
    release();
  });
});

describe('Loader', () => {
  it('says « Chargement... » in French and « Loading... » in English', async () => {
    const { unmount } = render(<Loader />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement...');
    unmount();

    await setLanguage('en');
    render(<Loader />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading...');
  });

  it('shows the label it is given, whatever the language', async () => {
    await setLanguage('en');
    render(<Loader label="Chargement des conteneurs…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement des conteneurs…');
  });
});

describe('PasswordInput', () => {
  it('names its show/hide button in the language in use', async () => {
    const { unmount } = render(<PasswordInput id="p" label="Mot de passe" />);
    expect(screen.getByRole('button', { name: 'Afficher le mot de passe' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(screen.getByRole('button', { name: 'Masquer le mot de passe' })).toBeInTheDocument();
    unmount();

    await setLanguage('en');
    render(<PasswordInput id="p" label="Password" />);
    await userEvent.click(screen.getByRole('button', { name: 'Show the password' }));
    expect(screen.getByRole('button', { name: 'Hide the password' })).toBeInTheDocument();
  });
});

describe('PasswordStrength', () => {
  it('writes the level and the criteria in French', () => {
    render(<PasswordStrength id="s" password="Abcdefghijkl1!" />);

    expect(screen.getByRole('status')).toHaveTextContent('Robustesse : Bon');
    expect(screen.getByText('12 caractères minimum')).toBeInTheDocument();
    expect(screen.getByText('Minuscules et majuscules')).toBeInTheDocument();
    expect(screen.getAllByText(/(respecté)/).length).toBe(4);
  });

  it('writes the level and the criteria in English, with the unmet ones announced', async () => {
    await setLanguage('en');
    render(<PasswordStrength id="s" password="abc" />);

    expect(screen.getByRole('status')).toHaveTextContent('Strength: Weak');
    expect(screen.getByText('At least 12 characters')).toBeInTheDocument();
    expect(screen.getByText('Lower and upper case letters')).toBeInTheDocument();
    expect(screen.getByText('At least one digit')).toBeInTheDocument();
    expect(screen.getAllByText(/(not met)/).length).toBeGreaterThan(0);
  });

  it('warns about a password that is too long, in both languages', async () => {
    const long = 'é'.repeat(40);
    const { unmount } = render(<PasswordStrength id="s" password={long} />);
    expect(screen.getByText('Trop long : 72 octets maximum (les lettres accentuées comptent double).')).toBeInTheDocument();
    unmount();

    await setLanguage('en');
    render(<PasswordStrength id="s" password={long} />);
    expect(screen.getByText('Too long: 72 bytes maximum (accented letters count double).')).toBeInTheDocument();
  });

  it('shows nothing about the level for an empty field', () => {
    render(<PasswordStrength id="s" password="" />);
    expect(within(screen.getByRole('status')).queryByText(/Robustesse/)).not.toBeInTheDocument();
  });
});
