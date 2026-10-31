import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClientEdit from '../ClientEdit';

// Hooks de données et toast simulés ; ClientForm, FormInput, ConfirmDialog… rendus pour de vrai.
const { useClient, useUpdateClient, updateMutateAsync, refetch, showToast } = vi.hoisted(() => ({
  useClient: vi.fn(),
  useUpdateClient: vi.fn(),
  updateMutateAsync: vi.fn(),
  refetch: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useClients', () => ({ useClient, useUpdateClient }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const CLIENT = {
  id: 7,
  code: 'CLI0007',
  name: 'PULLMAN TRANSIT',
  type: 'intermediaire',
  phone: '+237699001122',
  phone_2: '+237677001122',
  email: 'contact@pullman.cm',
  country: 'Cameroun',
  region: 'Littoral',
  city: 'Douala',
  street: null,
  bookings_count: 0,
};

function mockClient(state = {}) {
  useClient.mockReturnValue({
    data: CLIENT,
    isLoading: false,
    isError: false,
    error: null,
    isFetchedAfterMount: true,
    refetch,
    ...state,
  });
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname}</p>
      <p data-testid="resume-issue">{String(Boolean(location.state?.resumeIssue))}</p>
    </>
  );
}

function renderPage(entry = '/clients/7/edit') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/clients/:id/edit" element={<ClientEdit />} />
        <Route path="/clients/:id" element={<LocationDisplay />} />
        <Route path="/facturation/dossiers/:id" element={<LocationDisplay />} />
        <Route path="/clients" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

beforeEach(() => {
  vi.clearAllMocks();
  mockClient();
  useUpdateClient.mockReturnValue({ mutateAsync: updateMutateAsync });
  updateMutateAsync.mockImplementation(async ({ data }) => ({ ...CLIENT, ...data }));
});

describe('ClientEdit — chargement', () => {
  it('loads the client of the URL and pre-fills the form', () => {
    renderPage();

    expect(useClient).toHaveBeenCalledWith('7');
    expect(screen.getByRole('heading', { level: 1, name: 'Modifier PULLMAN TRANSIT' })).toBeInTheDocument();
    expect(screen.getByText('CLI0007')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('PULLMAN TRANSIT');
    expect(screen.getByLabelText(/^Catégorie/)).toHaveValue('intermediaire');
    expect(screen.getByLabelText('Téléphone')).toHaveValue('+237 6 99 00 11 22');
    expect(screen.getByLabelText('Second numéro')).toHaveValue('+237 6 77 00 11 22');
    expect(screen.getByRole('textbox', { name: 'Adresse' })).toHaveValue('');
  });

  it('waits for fresh data before showing the form (no stale values from the cache)', () => {
    mockClient({ isFetchedAfterMount: false });
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Chargement du client…');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows « Client introuvable » for an unknown client', () => {
    mockClient({ data: undefined, isError: true, error: Object.assign(new Error('Client introuvable.'), { status: 404 }) });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Client introuvable' })).toBeInTheDocument();
  });

  it('does not call the API for a malformed id', () => {
    mockClient({ data: undefined });
    renderPage('/clients/abc/edit');

    expect(useClient).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Client introuvable' })).toBeInTheDocument();
  });

  it('offers to retry on another error', async () => {
    mockClient({ data: undefined, isError: true, error: Object.assign(new Error('Erreur interne du serveur.'), { status: 500 }) });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('ClientEdit — enregistrement', () => {
  it('sends only the modified fields, confirms and returns to the client', async () => {
    renderPage();

    const city = screen.getByLabelText('Ville');
    await userEvent.clear(city);
    await userEvent.type(city, 'Yaoundé');
    await submit();

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { city: 'Yaoundé' } });
    expect(showToast).toHaveBeenCalledWith('Client « PULLMAN TRANSIT » modifié.');
    expect((await screen.findByTestId('location')).textContent).toBe('/clients/7');
  });

  it('resumes the operation in progress once saved (back to the invoice being issued, not to the client)', async () => {
    renderPage({
      pathname: '/clients/7/edit',
      state: { resume: true, returnTo: { to: '/facturation/dossiers/3', state: { resumeIssue: true } } },
    });

    await userEvent.type(screen.getByLabelText('NIU'), 'M012345678901A');
    await submit();

    expect(updateMutateAsync).toHaveBeenCalled();
    expect((await screen.findByTestId('location')).textContent).toBe('/facturation/dossiers/3');
    expect(screen.getByTestId('resume-issue')).toHaveTextContent('true');
  });

  it('ignores an external address as the operation to resume', async () => {
    renderPage({ pathname: '/clients/7/edit', state: { resume: true, returnTo: { to: '//evil.example/x' } } });

    await userEvent.type(screen.getByLabelText('Ville'), 'x');
    await submit();

    expect((await screen.findByTestId('location')).textContent).toBe('/clients/7');
  });

  it('sends an emptied field so that it is erased', async () => {
    renderPage();

    await userEvent.clear(screen.getByLabelText('E-mail'));
    await submit();

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { email: '' } });
  });

  it('erases a removed second phone', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Retirer ce numéro' }));
    await submit();

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { phone_2: '' } });
  });

  it('does not call the API when nothing changed', async () => {
    renderPage();

    await submit();

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect((await screen.findByTestId('location')).textContent).toBe('/clients/7');
  });

  it('shows a duplicate name refused by the server under the Name field', async () => {
    updateMutateAsync.mockRejectedValue(Object.assign(new Error('Le nom de client "SOCAMAR" est déjà utilisé.'), { status: 409 }));
    renderPage();

    const name = screen.getByLabelText(/^Nom/);
    await userEvent.clear(name);
    await userEvent.type(name, 'SOCAMAR');
    await submit();

    expect(await screen.findByText('Le nom de client "SOCAMAR" est déjà utilisé.', { selector: '#name-error' })).toBeInTheDocument();
    // On reste sur le formulaire, le champ en erreur.
    expect(screen.getByLabelText(/^Nom/)).toHaveAttribute('aria-invalid', 'true');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('validates on the client side before sending', async () => {
    renderPage();

    await userEvent.clear(screen.getByLabelText(/^Nom/));
    await submit();

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(screen.getByRole('alert', { name: 'Un champ est à corriger' })).toBeInTheDocument();
  });
});

describe('ClientEdit — annuler', () => {
  it('returns to the client directly when nothing was typed', async () => {
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect((await screen.findByTestId('location')).textContent).toBe('/clients/7');
  });

  it('asks before abandoning modifications', async () => {
    renderPage();

    await userEvent.type(screen.getByLabelText('Ville'), ' Nord');
    await userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    const dialog = screen.getByRole('dialog', { name: 'Abandonner la saisie ?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));
    expect((await screen.findByTestId('location')).textContent).toBe('/clients/7');
  });
});

describe('ClientEdit — identité légale', () => {
  it('pre-fills the NIU and sends only its normalised change', async () => {
    mockClient({ data: { ...CLIENT, niu: 'M012345678901A', rccm: null, cni_number: null } });
    renderPage();

    const niu = screen.getByLabelText('NIU');
    expect(niu).toHaveValue('M012345678901A');
    await userEvent.clear(niu);
    await userEvent.type(niu, 'p987 6543 2109 8z');
    await submit();

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { niu: 'P987654321098Z' } });
  });
});
