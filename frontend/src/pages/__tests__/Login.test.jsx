import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../Login';

const { login, auth } = vi.hoisted(() => ({ login: vi.fn(), auth: { current: {} } }));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.current }));

function renderLogin(entry = '/login') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<h1>Tableau de bord</h1>} />
        <Route path="/bookings" element={<h1>Page bookings</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

async function submit(user, { email = 'admin@example.com', password = 'secret' } = {}) {
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Mot de passe'), password);
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
}

const clearSessionNotice = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  auth.current = { login, isAuthenticated: false, sessionNotice: null, clearSessionNotice };
});

describe('Login', () => {
  it('validates the fields before calling the API', async () => {
    const user = userEvent.setup();
    renderLogin();

    await submit(user, { email: 'pas-un-email', password: '' });

    expect(screen.getByText('Adresse email invalide.')).toBeInTheDocument();
    expect(screen.getByText('Le mot de passe est requis.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('shows the FORTRANS brand', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1, name: 'FORTRANS Logistics' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/SOBRO/i);
  });

  it('shows the port photo as a decorative background, hidden from screen readers', () => {
    const { container } = renderLogin();

    const photo = container.querySelector('img[data-testid="login-background"]');
    expect(photo).not.toBeNull();
    expect(photo).toHaveAttribute('alt', '');
    expect(photo).toHaveAttribute('aria-hidden', 'true');
    expect(photo.getAttribute('src')).toMatch(/login-port/);
    // Image décorative : jamais exposée comme contenu, le formulaire reste le seul repère.
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('logs in and goes to the dashboard', async () => {
    const user = userEvent.setup();
    login.mockResolvedValue({ id: 1 });
    renderLogin();

    await submit(user);

    expect(login).toHaveBeenCalledWith('admin@example.com', 'secret');
    expect(await screen.findByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
  });

  it('shows the API message on wrong credentials and stays on the page', async () => {
    const user = userEvent.setup();
    login.mockRejectedValue({ response: { status: 401, data: { error: 'Email ou mot de passe incorrect.' } } });
    renderLogin();

    await submit(user);

    expect(await screen.findByText('Email ou mot de passe incorrect.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
  });

  it('explains that the server is unreachable on a network error', async () => {
    const user = userEvent.setup();
    login.mockRejectedValue(new Error('Network Error'));
    renderLogin();

    await submit(user);

    expect(await screen.findByText('Impossible de contacter le serveur. Veuillez réessayer plus tard.')).toBeInTheDocument();
  });

  it('disables the button while the request is pending (no double submit)', async () => {
    const user = userEvent.setup();
    login.mockReturnValue(new Promise(() => {}));
    renderLogin();

    await submit(user);

    expect(screen.getByRole('button', { name: 'Connexion...' })).toBeDisabled();
  });
});

describe('Login — session et confort', () => {
  it('explains why the user was sent back to the login page', () => {
    auth.current.sessionNotice = 'auth:session.refused';
    renderLogin();

    expect(screen.getByRole('status')).toHaveTextContent('Votre session a expiré ou votre compte a été désactivé. Reconnectez-vous.');
  });

  it('returns to the page that was requested before logging in', async () => {
    const user = userEvent.setup();
    login.mockResolvedValue({ id: 1 });
    renderLogin({ pathname: '/login', state: { from: '/bookings' } });

    await submit(user);

    expect(await screen.findByRole('heading', { name: 'Page bookings' })).toBeInTheDocument();
  });

  it('sends an already logged-in user straight to the dashboard', () => {
    auth.current.isAuthenticated = true;
    renderLogin();

    expect(screen.getByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
  });

  it('helps password managers (autocomplete) and lets the user show the password', async () => {
    const user = userEvent.setup();
    renderLogin();

    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
    const password = screen.getByLabelText('Mot de passe');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    await user.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(password).toHaveAttribute('type', 'text');
  });
});

describe('Login — langue', () => {
  it('offers the choice of the language before signing in, French being the current one', () => {
    renderLogin();

    const group = screen.getByRole('group', { name: 'Choix de la langue' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Français' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches the whole page to English from that choice, and back', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('button', { name: 'English' }));

    expect(screen.getByText('Sign in to your workspace')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('you@fortrans.cm')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Français' }));
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeInTheDocument();
  });

  it('validates the fields in English', async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.click(screen.getByRole('button', { name: 'English' }));

    await user.type(screen.getByLabelText('Email'), 'pas-un-email');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Invalid email address.')).toBeInTheDocument();
    expect(screen.getByText('The password is required.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('shows the server message as it comes (the server answers in the language of the browser)', async () => {
    const user = userEvent.setup();
    login.mockRejectedValue({ response: { status: 401, data: { error: 'Incorrect email or password.' } } });
    renderLogin();
    await user.click(screen.getByRole('button', { name: 'English' }));

    await user.type(screen.getByLabelText('Email'), 'admin@example.com');
    await user.type(screen.getByLabelText('Password'), 'mauvais');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
  });

  it('says in English when the server cannot be reached', async () => {
    const user = userEvent.setup();
    login.mockRejectedValue(new Error('Network Error'));
    renderLogin();
    await user.click(screen.getByRole('button', { name: 'English' }));

    await user.type(screen.getByLabelText('Email'), 'admin@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to reach the server. Please try again later.');
  });

  it('writes the session notice in the language in use, even if it was raised in the other one', async () => {
    auth.current.sessionNotice = 'auth:session.refused';
    const user = userEvent.setup();
    renderLogin();
    expect(screen.getByRole('status')).toHaveTextContent('Votre session a expiré');

    await user.click(screen.getByRole('button', { name: 'English' }));

    expect(screen.getByRole('status')).toHaveTextContent('Your session has expired or your account has been deactivated. Sign in again.');
  });
});
