import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClientNew from '../ClientNew';

const { useCreateClient, createMutateAsync, showToast } = vi.hoisted(() => ({
  useCreateClient: vi.fn(),
  createMutateAsync: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useClients', () => ({ useCreateClient }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

function LocationDisplay() {
  return <p data-testid="location">{useLocation().pathname}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/clients/new']}>
      <Routes>
        <Route path="/clients/new" element={<ClientNew />} />
        <Route path="/clients" element={<LocationDisplay />} />
        <Route path="/clients/:id" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Créer le client' }));

beforeEach(() => {
  vi.clearAllMocks();
  useCreateClient.mockReturnValue({ mutateAsync: createMutateAsync });
  createMutateAsync.mockImplementation(async (data) => ({ id: 53, code: 'CLI0053', ...data }));
});

describe('ClientNew', () => {
  it('starts with the name focused, type « client » and country Cameroun', async () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau client' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Type/)).toHaveValue('client');
    expect(screen.getByLabelText('Pays')).toHaveValue('Cameroun');
    await waitFor(() => expect(screen.getByLabelText(/^Nom/)).toHaveFocus());
  });

  it('creates the client without the empty fields, confirms with its code and opens its page', async () => {
    renderPage();

    await userEvent.type(screen.getByLabelText(/^Nom/), '  SOCAMAR ');
    await userEvent.type(screen.getByLabelText('Téléphone'), '699 00 11 22');
    await submit();

    expect(createMutateAsync).toHaveBeenCalledWith({ name: 'SOCAMAR', type: 'client', phone: '699 00 11 22', country: 'Cameroun' });
    expect(showToast).toHaveBeenCalledWith('Client « SOCAMAR » créé (CLI0053).');
    expect(await screen.findByTestId('location')).toHaveTextContent('/clients/53');
  });

  it('previews the international format of the phone', async () => {
    renderPage();

    await userEvent.type(screen.getByLabelText('Téléphone'), '699-00-11-22');

    expect(screen.getByText('+237 6 99 00 11 22')).toBeInTheDocument();
  });

  it('does not flag an untouched required field when leaving it, only at submit', async () => {
    renderPage();

    await userEvent.tab();

    expect(screen.queryByText('Le nom du client est requis.')).not.toBeInTheDocument();
  });

  it('checks the format of a modified field as soon as it is left', async () => {
    renderPage();

    await userEvent.type(screen.getByLabelText('E-mail'), 'pas-un-email');
    await userEvent.tab();

    expect(screen.getByText("L'adresse e-mail n'est pas valide.")).toBeInTheDocument();
  });

  it('lists the errors in a focused summary after a refused submit', async () => {
    renderPage();

    await submit();

    const summary = screen.getByRole('alert', { name: 'Un champ est à corriger' });
    // Focus posé à l'image suivante, une fois le récapitulatif affiché.
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getByRole('link', { name: 'Nom' })).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('shows a server error that concerns no field above the form', async () => {
    createMutateAsync.mockRejectedValue(new Error('Cette valeur existe déjà.'));
    renderPage();

    await userEvent.type(screen.getByLabelText(/^Nom/), 'SOCAMAR');
    await submit();

    expect(await screen.findByText('Cette valeur existe déjà.')).toBeInTheDocument();
    expect(showToast).not.toHaveBeenCalled();
  });
});
