import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BookingNew from '../BookingNew';
import BookingEdit from '../BookingEdit';

// Hooks de données et toast simulés ; BookingForm, Combobox, ClientSelect,
// FormInput, ConfirmDialog… rendus pour de vrai.
const { useBooking, useCreateBooking, useUpdateBooking, useShippingCompanies, useClientSearch, createMutateAsync, updateMutateAsync, refetch, showToast } =
  vi.hoisted(() => ({
    useBooking: vi.fn(),
    useCreateBooking: vi.fn(),
    useUpdateBooking: vi.fn(),
    useShippingCompanies: vi.fn(),
    useClientSearch: vi.fn(),
    createMutateAsync: vi.fn(),
    updateMutateAsync: vi.fn(),
    refetch: vi.fn(),
    showToast: vi.fn(),
  }));

vi.mock('../../hooks/useBookings', () => ({ useBooking, useCreateBooking, useUpdateBooking, useShippingCompanies }));
vi.mock('../../hooks/useClientSearch', () => ({ useClientSearch }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const BOOKING = {
  id: 7,
  booking_number: 'BK9900001',
  shipping_company: 'MAERSK',
  client_id: 5,
  client_name: 'CLIENT ALPHA',
  start_date: '2026-04-01',
  end_date: '2026-04-15',
  status: 'en_cours',
};

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname}</p>;
}

function renderAt(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/bookings/new" element={<BookingNew />} />
        <Route path="/bookings/:id/edit" element={<BookingEdit />} />
        <Route path="/bookings/:id" element={<LocationDisplay />} />
        <Route path="/bookings" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const field = (name) => screen.getByLabelText(name);

// Création : le premier champ (compagnie) a le focus dès l'ouverture.
async function renderNew(entry = '/bookings/new') {
  renderAt(entry);
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Compagnie maritime' })).toHaveFocus());
}
const companyField = () => screen.getByRole('combobox', { name: 'Compagnie maritime' });
const clientField = () => screen.getByRole('combobox', { name: 'Client' });

async function chooseClient(user, label = 'CLIENT ALPHA') {
  await user.click(clientField());
  await user.click(screen.getByRole('option', { name: new RegExp(label) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useCreateBooking.mockReturnValue({ mutateAsync: createMutateAsync });
  useUpdateBooking.mockReturnValue({ mutateAsync: updateMutateAsync });
  useShippingCompanies.mockReturnValue({ data: ['CMA CGM', 'MAERSK', 'MSC'] });
  useClientSearch.mockImplementation((selectedId) => ({
    options: [
      { value: '5', label: 'CLIENT ALPHA', hint: 'CLI0005' },
      { value: '6', label: 'CLIENT BETA', hint: 'CLI0006' },
    ],
    loading: false,
    onSearch: vi.fn(),
    selectedLabel: { 5: 'CLIENT ALPHA', 6: 'CLIENT BETA' }[selectedId] ?? null,
  }));
  useBooking.mockReturnValue({ data: BOOKING, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch });
  createMutateAsync.mockImplementation(async (data) => ({ id: 99, ...data }));
  updateMutateAsync.mockImplementation(async ({ data }) => ({ ...BOOKING, ...data }));
});

describe('BookingNew', () => {
  it('has the title, the automatic number and computed-status notices, the company focused', async () => {
    await renderNew();

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau booking' })).toBeInTheDocument();
    expect(screen.getByText(/numéro de booking est attribué automatiquement \(BK0001, BK0002…\)/)).toBeInTheDocument();
    expect(screen.getByText(/calculé automatiquement à partir des conteneurs/)).toBeInTheDocument();
    // Le numéro n'est pas saisi.
    expect(screen.queryByLabelText(/^N° de booking/)).not.toBeInTheDocument();
  });

  it('creates the booking without number (attributed by the server), confirms with it and opens it', async () => {
    createMutateAsync.mockImplementation(async (data) => ({ id: 99, booking_number: 'BK0001', ...data }));
    const user = userEvent.setup();
    await renderNew();

    await user.type(companyField(), 'mae');
    await user.keyboard('{Enter}');
    await chooseClient(user);
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.type(field(/^Date de fin/), '2026-10-31');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(createMutateAsync).toHaveBeenCalledWith({
      shipping_company: 'MAERSK',
      client_id: 5,
      start_date: '2026-10-01',
      end_date: '2026-10-31',
    });
    expect(showToast).toHaveBeenCalledWith('Booking « BK0001 » créé.');
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/99');
  });

  it('accepts a new shipping company typed in the combobox', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(companyField(), 'ONE Line');
    await user.click(screen.getByRole('option', { name: 'Utiliser « ONE Line »' }));

    expect(companyField()).toHaveValue('ONE Line');
  });

  it('pre-selects the client given in the URL (from a client page)', () => {
    renderAt('/bookings/new?client_id=6');

    expect(clientField()).toHaveValue('CLIENT BETA');
  });

  it('omits an empty end date', async () => {
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await user.type(companyField(), 'MSC');
    await user.keyboard('{Enter}');
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(createMutateAsync).toHaveBeenCalledWith({ shipping_company: 'MSC', client_id: 5, start_date: '2026-10-01' });
  });

  it('lists every missing required field in a focused summary', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    const summary = screen.getByRole('alert', { name: '3 champs sont à corriger' });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getByRole('link', { name: 'Compagnie maritime' })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'Client' })).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('refuses an end date before the start date', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^Date de début/), '2026-10-10');
    await user.type(field(/^Date de fin/), '2026-10-01');
    await user.tab();

    expect(screen.getByText('La date de fin doit être postérieure ou égale à la date de début.')).toBeInTheDocument();
  });

  it('clears the end date error when the start date is moved back (linked fields)', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^Date de début/), '2026-10-10');
    await user.type(field(/^Date de fin/), '2026-10-01');
    await user.tab();
    expect(screen.getByText('La date de fin doit être postérieure ou égale à la date de début.')).toBeInTheDocument();

    await user.clear(field(/^Date de début/));
    await user.type(field(/^Date de début/), '2026-09-01');
    await user.tab();

    expect(screen.queryByText('La date de fin doit être postérieure ou égale à la date de début.')).not.toBeInTheDocument();
  });

  it('shows an unknown client refused by the server under the Client field', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error("Le client #5 n'existe pas."), { status: 404 }));
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await user.type(companyField(), 'MSC');
    await user.keyboard('{Enter}');
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(await screen.findByText("Le client #5 n'existe pas.", { selector: '#client_id-error' })).toBeInTheDocument();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('shows at the top an API error about a field absent from the form (rare number collision)', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error('Le numéro de booking "BK0007" est déjà utilisé.'), { status: 409 }));
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await user.type(companyField(), 'MSC');
    await user.keyboard('{Enter}');
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Le numéro de booking "BK0007" est déjà utilisé.');
  });
});

describe('BookingEdit', () => {
  it('pre-fills the form with the booking', () => {
    renderAt('/bookings/7/edit');

    expect(useBooking).toHaveBeenCalledWith('7');
    expect(screen.getByRole('heading', { level: 1, name: 'Modifier BK9900001' })).toBeInTheDocument();
    // Le numéro est affiché, pas modifiable.
    expect(screen.getByText(/le numéro n’est pas modifiable/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^N° de booking/)).not.toBeInTheDocument();
    expect(companyField()).toHaveValue('MAERSK');
    expect(clientField()).toHaveValue('CLIENT ALPHA');
    expect(field(/^Date de début/)).toHaveValue('2026-04-01');
    expect(field(/^Date de fin/)).toHaveValue('2026-04-15');
  });

  it('sends only the end date when it is the only change, then returns to the booking', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.clear(field(/^Date de fin/));
    await user.type(field(/^Date de fin/), '2026-04-30');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { end_date: '2026-04-30' } });
    expect(showToast).toHaveBeenCalledWith('Booking « BK9900001 » modifié.');
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/7');
  });

  it('erases the end date with null', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.clear(field(/^Date de fin/));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { end_date: null } });
  });

  it('changes the client', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await chooseClient(user, 'CLIENT BETA');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { client_id: 6 } });
  });

  it('does not call the API when nothing changed', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/7');
  });

  it('waits for fresh data before showing the form', () => {
    useBooking.mockReturnValue({ data: BOOKING, isLoading: false, isError: false, isFetchedAfterMount: false, refetch });
    renderAt('/bookings/7/edit');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement du booking…');
  });

  it('shows « Booking introuvable » for an unknown booking, and for a malformed id without calling the API', () => {
    useBooking.mockReturnValue({ data: undefined, isError: true, error: Object.assign(new Error('Réservation introuvable.'), { status: 404 }), refetch });
    const { unmount } = renderAt('/bookings/999/edit');
    expect(screen.getByRole('heading', { name: 'Booking introuvable' })).toBeInTheDocument();
    unmount();

    useBooking.mockClear();
    renderAt('/bookings/abc/edit');
    expect(useBooking).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Booking introuvable' })).toBeInTheDocument();
  });
});
