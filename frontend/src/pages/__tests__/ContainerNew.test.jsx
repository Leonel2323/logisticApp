import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerNew from '../ContainerNew';

const { useBookings, useBooking, useClients, useClient, useCreateContainer, createMutateAsync, showToast } = vi.hoisted(() => ({
  useBookings: vi.fn(),
  useBooking: vi.fn(),
  useClients: vi.fn(),
  useClient: vi.fn(),
  useCreateContainer: vi.fn(),
  createMutateAsync: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useBookings', () => ({ useBookings, useBooking }));
vi.mock('../../hooks/useClients', () => ({ useClients, useClient }));
vi.mock('../../hooks/useContainers', () => ({ useCreateContainer }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const BOOKING_103 = { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING', client_id: 62, client_name: 'WOURI LOGISTICS 11' };
const BOOKING_104 = { id: 104, booking_number: 'ZU1400004', shipping_company: 'MAERSK', client_id: 62, client_name: 'WOURI LOGISTICS 11' };

const notFound = Object.assign(new Error('Réservation introuvable.'), { status: 404 });

// GET /bookings/:id simulé : 103 existe, tout autre id renvoie 404.
function bookingById(id) {
  if (!id) return { data: undefined, isLoading: false, isError: false, error: null };
  if (String(id) === '103') return { data: BOOKING_103, isLoading: false, isError: false, error: null };
  return { data: undefined, isLoading: false, isError: true, error: notFound };
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
    </>
  );
}

function renderPage(search = '', state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/containers/new', search, state }]}>
      <Routes>
        <Route path="/containers/new" element={<ContainerNew />} />
        <Route path="/containers" element={<LocationDisplay />} />
        <Route path="/containers/:id" element={<LocationDisplay />} />
        <Route path="/bookings/:id" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const bookingField = () => screen.getByRole('combobox', { name: 'Booking' });
// Booking imposé par ?booking_id (création depuis sa fiche) : affiché, non modifiable.
const lockedBooking = () => screen.getByRole('group', { name: 'Booking' });
const numberField = () => screen.getByLabelText(/numéro de conteneur/i);
const submit = () => screen.getByRole('button', { name: 'Créer le conteneur' });
const location = () => screen.getByTestId('location').textContent;

// Champs obligatoires remplis, booking imposé par ?booking_id=103.
async function fillRequired(user) {
  await waitFor(() => expect(lockedBooking()).toHaveTextContent('ZU1400003'));
  await user.type(numberField(), 'MSCU1234567');
  await user.selectOptions(screen.getByLabelText(/^type/i), '40HC');
  await user.selectOptions(screen.getByLabelText(/^état/i), 'PLEIN');
}

beforeEach(() => {
  vi.clearAllMocks();
  useBookings.mockReturnValue({
    data: { bookings: [BOOKING_103, BOOKING_104], pagination: { page: 1, limit: 10, total: 2, totalPages: 1 } },
    isFetching: false,
  });
  useBooking.mockImplementation(bookingById);
  useClients.mockReturnValue({ data: { clients: [{ id: 62, name: 'WOURI LOGISTICS 11', code: 'CLI0062' }] }, isFetching: false });
  useClient.mockReturnValue({ data: undefined });
  useCreateContainer.mockReturnValue({ mutateAsync: createMutateAsync, isPending: false });
  createMutateAsync.mockResolvedValue({ id: 9, container_number: 'MSCU1234567' });
});

describe('ContainerNew — mise en page', () => {
  it('shows the breadcrumb, the title and the three sections', () => {
    renderPage();

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute('href', '/containers');
    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau conteneur' })).toBeInTheDocument();
    ['Identification', 'Rattachement', 'Marchandise et arrivée'].forEach((name) =>
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    );
  });

  it('focuses the container number first, with a capital-letter keyboard and no spell-check', () => {
    renderPage();

    expect(numberField()).toHaveFocus();
    expect(numberField()).toHaveAttribute('autocapitalize', 'characters');
    expect(numberField()).toHaveAttribute('spellcheck', 'false');
  });

  it('offers the 40HC type and the categories, « Standard » by default', () => {
    renderPage();

    expect(screen.getByRole('option', { name: '40HC' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^catégorie/i)).toHaveValue('standard');
    expect(screen.getByRole('option', { name: 'Frigorifique (reefer)' })).toBeInTheDocument();
  });
});

describe('ContainerNew — paramètre ?booking_id', () => {
  it('locks the booking given by ?booking_id=103 (from its page), shown with its company and client', async () => {
    renderPage('?booking_id=103');

    await waitFor(() => expect(lockedBooking()).toHaveTextContent('ZU1400003'));
    expect(lockedBooking()).toHaveTextContent('YANG MING · WOURI LOGISTICS 11');
    // Non modifiable ici : aucune liste de choix du booking.
    expect(screen.queryByRole('combobox', { name: 'Booking' })).not.toBeInTheDocument();
    expect(screen.getByText('Fixé depuis la fiche de ce booking : le conteneur y sera rattaché.')).toBeInTheDocument();
  });

  it('created from the booking page, opens the container whose « Retour » leads back to that booking', async () => {
    const user = userEvent.setup();
    const bookingPage = { to: '/bookings/103?page=2', state: { from: '/bookings?status=retard' } };
    renderPage('?booking_id=103', { returnTo: bookingPage });
    await fillRequired(user);
    await user.click(submit());

    await waitFor(() => expect(location()).toBe('/containers/9'));
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: bookingPage.to, fromState: bookingPage.state });
  });

  it('cancelled from the booking page, goes back to that booking as it was', async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103', { returnTo: { to: '/bookings/103', state: { from: '/bookings?status=retard' } } });
    await waitFor(() => expect(lockedBooking()).toBeInTheDocument());

    await user.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(location()).toBe('/bookings/103');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/bookings?status=retard' });
  });

  it('shows « Booking introuvable » and leaves the field empty with ?booking_id=9999', () => {
    renderPage('?booking_id=9999');

    expect(bookingField()).toHaveValue('');
    expect(screen.getByText('Booking introuvable')).toBeInTheDocument();
  });

  it('treats a malformed id as not found without calling the API', () => {
    renderPage('?booking_id=abc');

    expect(screen.getByText('Booking introuvable')).toBeInTheDocument();
    expect(useBooking).not.toHaveBeenCalledWith('abc');
  });

  it('does not call a booking « introuvable » when it only failed to load (network)', () => {
    useBooking.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('Serveur injoignable.') });
    renderPage('?booking_id=103');

    expect(screen.queryByText('Booking introuvable')).not.toBeInTheDocument();
  });

  it('keeps the list filters on the breadcrumb, like « Annuler »', () => {
    renderPage('', { returnTo: { to: '/containers?type=40HC', state: null } });

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Conteneurs' })).toHaveAttribute(
      'href',
      '/containers?type=40HC'
    );
  });

  it('leaves the field empty without the parameter', () => {
    renderPage();

    expect(bookingField()).toHaveValue('');
    expect(screen.queryByText('Booking introuvable')).not.toBeInTheDocument();
  });
});

describe('ContainerNew — validation', () => {
  it('lists the missing fields in a focused summary, linked to each field', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(submit());

    const summary = await screen.findByRole('alert', { name: /champs sont à corriger/ });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getByRole('link', { name: 'Numéro de conteneur' })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'Booking' })).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('checks the number format when leaving the field, after normalization', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(numberField(), 'MS#1');
    await user.tab();
    expect(await screen.findByText('Le numéro de conteneur doit être alphanumérique.')).toBeInTheDocument();

    await user.clear(numberField());
    await user.type(numberField(), 'ab-1');
    await user.tab();
    expect(await screen.findByText('Le numéro de conteneur doit contenir au moins 4 caractères.')).toBeInTheDocument();
  });

  it('shows how a number with spaces or dashes will be saved', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(numberField(), 'mscu 123456-7');

    expect(screen.getByText('MSCU1234567')).toBeInTheDocument();
  });
});

describe('ContainerNew — envoi', () => {
  it('sends the normalized number, the category and the arrival in Douala time; omits empty optional fields', async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.clear(numberField());
    await user.type(numberField(), 'mscu 123456-7');
    await user.selectOptions(screen.getByLabelText(/^catégorie/i), 'reefer');
    fireEvent.change(screen.getByLabelText(/date d'arrivée/i), { target: { value: '2026-10-14T08:30' } });
    await user.click(submit());

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalledTimes(1));
    expect(createMutateAsync).toHaveBeenCalledWith({
      container_number: 'MSCU1234567',
      type: '40HC',
      state: 'PLEIN',
      category: 'reefer',
      booking_id: 103,
      arrival_datetime: '2026-10-14T08:30:00+01:00',
    });
  });

  it('confirms the creation, then opens the new container (owner page)', async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103', { returnTo: { to: '/containers?type=40HC', state: null } });
    await fillRequired(user);
    await user.click(submit());

    await waitFor(() => expect(location()).toBe('/containers/9'));
    expect(showToast).toHaveBeenCalledWith('Conteneur « MSCU1234567 » créé.');
    // La fiche ramène à la liste filtrée d'où l'on venait.
    expect(JSON.parse(screen.getByTestId('state').textContent).from).toBe('/containers?type=40HC');
  });

  it('places the API error under the right field, never twice and without a toast', async () => {
    const user = userEvent.setup();
    const message = 'Le numéro de conteneur "MSCU1234567" est déjà utilisé.';
    createMutateAsync.mockRejectedValue(new Error(message));
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(submit());

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(numberField()).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(numberField()).toHaveFocus());
    expect(showToast).not.toHaveBeenCalled();
  });

  it('shows a general error at the top, never a technical message', async () => {
    const user = userEvent.setup();
    createMutateAsync.mockRejectedValue(new Error(''));
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(submit());

    expect(await screen.findByText('Impossible de créer le conteneur.')).toBeInTheDocument();
  });

  it('freezes the form while saving', async () => {
    const user = userEvent.setup();
    let resolve;
    createMutateAsync.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(submit());

    expect(await screen.findByRole('button', { name: 'Création…' })).toBeDisabled();
    expect(numberField()).toBeDisabled();
    resolve({ id: 9, container_number: 'MSCU1234567' });
    await waitFor(() => expect(location()).toBe('/containers/9'));
  });
});

describe('ContainerNew — abandon', () => {
  it('goes straight back to the trigger page when nothing was typed', async () => {
    const user = userEvent.setup();
    renderPage('', { returnTo: { to: '/bookings/103', state: null } });

    await user.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(location()).toBe('/bookings/103');
  });

  it('asks before losing a started entry', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(numberField(), 'MSCU');

    await user.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    const dialog = screen.getByRole('dialog', { name: 'Quitter la saisie ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Abandonner' }));
    expect(location()).toBe('/containers');
  });
});

describe('ContainerNew — date du moment, expéditeur et destinataire', () => {
  it('pre-fills the arrival with the current date and time in Douala, still editable', () => {
    // 16/10/2026 08:45 UTC = 09:45 à Douala (UTC+1). Seule la date est simulée.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-16T08:45:00Z'));
    try {
      renderPage('?booking_id=103');
    } finally {
      vi.useRealTimers();
    }

    const arrival = screen.getByLabelText(/date d'arrivée/i);
    expect(arrival).toHaveValue('2026-10-16T09:45');
    expect(arrival).toBeEnabled();
    // L'arrivée est enregistrée comme un mouvement IN, à cette date.
    expect(
      screen.getByText('Mouvement IN enregistré à cette date. Pré-remplie avec la date et l’heure actuelles ; modifiable avant l’enregistrement.')
    ).toBeInTheDocument();
    expect(screen.getByText('Facultatif. L’arrivée est enregistrée comme un mouvement IN, à l’heure de Douala.')).toBeInTheDocument();
  });

  it('separates the sender from the consignee and sends the consignee chosen', async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);

    expect(screen.getByText('Facultatif : par défaut, le client du booking (WOURI LOGISTICS 11).')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Client destinataire' }));
    await user.click(screen.getByRole('option', { name: /WOURI LOGISTICS 11/ }));
    await user.click(submit());

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalledTimes(1));
    expect(createMutateAsync.mock.calls[0][0]).toMatchObject({ consignee_client_id: 62 });
    expect(createMutateAsync.mock.calls[0][0]).not.toHaveProperty('client_id');
  });

  it('places an unknown consignee refused by the server under its own field', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error("Le client destinataire #62 n'existe pas."), { status: 404 }));
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(screen.getByRole('combobox', { name: 'Client destinataire' }));
    await user.click(screen.getByRole('option', { name: /WOURI LOGISTICS 11/ }));
    await user.click(submit());

    expect(await screen.findByText("Le client destinataire #62 n'existe pas.", { selector: '#consignee_client_id-error' })).toBeInTheDocument();
  });
});
