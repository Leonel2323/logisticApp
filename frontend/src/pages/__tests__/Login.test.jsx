import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../Login';

const { login } = vi.hoisted(() => ({ login: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login }) }));

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<h1>Tableau de bord</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

async function submit(user, { email = 'admin@example.com', password = 'secret' } = {}) {
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Mot de passe'), password);
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
}

beforeEach(() => {
  vi.clearAllMocks();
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
