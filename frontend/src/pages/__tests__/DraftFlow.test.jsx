import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClientNew from '../ClientNew';

// Brouillons de bout en bout sur une vraie page de création : vrais hooks (React Query),
// formulaire, boîte « Quitter la saisie ? » ; seule l'API est simulée.
const { draftApi, useCreateClient, createMutateAsync, showToast, useAuth } = vi.hoisted(() => ({
  draftApi: { getDrafts: vi.fn(), getDraft: vi.fn(), createDraft: vi.fn(), updateDraft: vi.fn(), deleteDraft: vi.fn() },
  useCreateClient: vi.fn(),
  createMutateAsync: vi.fn(),
  showToast: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock('../../services/draftService', () => draftApi);
vi.mock('../../hooks/useClients', () => ({ useCreateClient }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));

const SAVED_AT = '2026-10-16T09:42:00.000Z';
const DRAFT_12 = {
  id: 12,
  resource: 'clients',
  label: 'SOCAMAR',
  data: { name: 'SOCAMAR', type: 'imp_exp', phone: '699 00 11 22', country: 'Cameroun', removed_field: 'x' },
  created_at: SAVED_AT,
  updated_at: SAVED_AT,
};

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderAt(entry) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/clients/new" element={<ClientNew />} />
          <Route path="/clients" element={<LocationDisplay />} />
          <Route path="/clients/:id" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const nameField = () => screen.getByLabelText(/^Nom/);
const location = () => screen.getByTestId('location').textContent;
const cancel = () => userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({ can: () => true });
  useCreateClient.mockReturnValue({ mutateAsync: createMutateAsync });
  createMutateAsync.mockImplementation(async (data) => ({ id: 53, code: 'CLI0053', ...data }));
  draftApi.getDrafts.mockResolvedValue([]);
  draftApi.getDraft.mockResolvedValue(DRAFT_12);
  draftApi.createDraft.mockImplementation(async (data) => ({ id: 31, ...data, created_at: SAVED_AT, updated_at: SAVED_AT }));
  draftApi.updateDraft.mockImplementation(async (id, data) => ({ id, ...DRAFT_12, ...data, updated_at: SAVED_AT }));
  draftApi.deleteDraft.mockResolvedValue(null);
});

describe('Enregistrer le brouillon (sans quitter)', () => {
  it('keeps the entry on the server, says so only after the answer, and stays on the form', async () => {
    let answer;
    draftApi.createDraft.mockImplementation((data) => new Promise((resolve) => (answer = () => resolve({ id: 31, ...data, updated_at: SAVED_AT }))));
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCAMAR');

    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    // En attente du serveur : rien n'est annoncé comme enregistré.
    expect(screen.queryByText(/Brouillon enregistré/)).not.toBeInTheDocument();
    expect(draftApi.createDraft).toHaveBeenCalledWith({
      resource: 'clients',
      label: 'SOCAMAR',
      data: expect.objectContaining({ name: 'SOCAMAR', country: 'Cameroun' }),
    });
    answer();
    expect(await screen.findByText(/Brouillon enregistré le 16\/10\/2026/)).toBeInTheDocument();
    expect(nameField()).toHaveValue('SOCAMAR');
  });

  it('updates the same draft the second time (never a duplicate)', async () => {
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCA');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    await screen.findByText(/Brouillon enregistré/);

    await userEvent.type(nameField(), 'MAR');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    await waitFor(() => expect(draftApi.updateDraft).toHaveBeenCalledWith(31, expect.objectContaining({ label: 'SOCAMAR' })));
    expect(draftApi.createDraft).toHaveBeenCalledTimes(1);
  });
});

describe('Quitter la saisie ? — trois choix explicites', () => {
  it('« Continuer la saisie » closes the dialog and keeps everything typed', async () => {
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCAMAR');
    await cancel();

    const dialog = screen.getByRole('dialog', { name: 'Quitter la saisie ?' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Continuer la saisie' })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(nameField()).toHaveValue('SOCAMAR');
    expect(draftApi.createDraft).not.toHaveBeenCalled();
  });

  it('« Continuer plus tard » saves the draft, then leaves and says where to find it', async () => {
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCAMAR');
    await cancel();

    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continuer plus tard' }));

    await waitFor(() => expect(location()).toBe('/clients'));
    expect(draftApi.createDraft).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Brouillon « SOCAMAR » enregistré : reprenez-le depuis « Nouveau client ».');
  });

  it('« Continuer plus tard » that fails stays on the form, with the entry intact and the reason', async () => {
    draftApi.createDraft.mockRejectedValue(new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.'));
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCAMAR');
    await cancel();

    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuer plus tard' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    expect(screen.queryByTestId('location')).not.toBeInTheDocument();
    expect(showToast).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));
    expect(nameField()).toHaveValue('SOCAMAR');
  });

  it('« Abandonner » leaves without keeping anything', async () => {
    renderAt('/clients/new');
    await userEvent.type(nameField(), 'SOCAMAR');
    await cancel();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('les informations saisies pour ce client sont définitivement perdues.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

    expect(location()).toBe('/clients');
    expect(draftApi.createDraft).not.toHaveBeenCalled();
  });
});

describe('Reprendre un brouillon', () => {
  it('restores the saved entry (known fields only) and marks the form as a draft', async () => {
    renderAt('/clients/new?brouillon=12');

    expect(await screen.findByDisplayValue('SOCAMAR')).toBeInTheDocument();
    expect(draftApi.getDraft).toHaveBeenCalledWith('12');
    expect(screen.getByLabelText('Téléphone')).toHaveValue('699 00 11 22');
    expect(screen.getByText(/^Brouillon · enregistré le 16\/10\/2026/)).toBeInTheDocument();
  });

  it('deletes the draft once the client is really created (not before)', async () => {
    renderAt('/clients/new?brouillon=12');
    await screen.findByDisplayValue('SOCAMAR');

    await userEvent.click(screen.getByRole('button', { name: 'Créer le client' }));

    await waitFor(() => expect(location()).toBe('/clients/53'));
    expect(createMutateAsync).toHaveBeenCalled();
    await waitFor(() => expect(draftApi.deleteDraft).toHaveBeenCalledWith(12));
  });

  it('keeps the draft when the creation is refused', async () => {
    createMutateAsync.mockRejectedValue(new Error('Un client porte déjà ce nom.'));
    renderAt('/clients/new?brouillon=12');
    await screen.findByDisplayValue('SOCAMAR');

    await userEvent.click(screen.getByRole('button', { name: 'Créer le client' }));

    expect(await screen.findByText('Un client porte déjà ce nom.')).toBeInTheDocument();
    expect(draftApi.deleteDraft).not.toHaveBeenCalled();
  });

  it('abandoning changes on a resumed draft says the draft itself stays available', async () => {
    renderAt('/clients/new?brouillon=12');
    await screen.findByDisplayValue('SOCAMAR');
    await userEvent.type(nameField(), ' SA');
    await cancel();

    expect(screen.getByRole('dialog')).toHaveTextContent('les modifications faites depuis le dernier enregistrement sont perdues ; le brouillon reste disponible.');
  });

  it('says when the draft no longer exists, with a blank form', async () => {
    draftApi.getDraft.mockRejectedValue(Object.assign(new Error('Brouillon introuvable.'), { status: 404 }));
    renderAt('/clients/new?brouillon=99');

    expect(await screen.findByText(/Ce brouillon n’existe plus/)).toBeInTheDocument();
    expect(nameField()).toHaveValue('');
  });
});

describe('Brouillons en attente : informé sans être interrompu', () => {
  it('shows a folded reminder on the creation page; the new form stays usable', async () => {
    draftApi.getDrafts.mockResolvedValue([{ id: 12, resource: 'clients', label: 'SOCAMAR', updated_at: SAVED_AT }]);
    renderAt('/clients/new');

    const toggle = await screen.findByRole('button', { name: /1 brouillon de client en attente/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(nameField()).toBeEnabled();

    await userEvent.click(toggle);
    expect(screen.getByRole('link', { name: 'Reprendre le brouillon « SOCAMAR »' })).toHaveAttribute('href', '/clients/new?brouillon=12');
  });

  it('asks the drafts only of the forms the account may use', () => {
    useAuth.mockReturnValue({ can: () => false });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/clients/new']}>
          <Routes>
            <Route path="/clients/new" element={<ClientNew />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(draftApi.getDrafts).not.toHaveBeenCalled();
  });
});
