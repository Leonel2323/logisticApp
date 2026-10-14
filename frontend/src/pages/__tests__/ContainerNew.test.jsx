import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerNew from '../ContainerNew';

const { useBookings, useBooking, useClients, useClient, useCreateContainer, createMutate, showToast } = vi.hoisted(() => ({
  useBookings: vi.fn(),
  useBooking: vi.fn(),
  useClients: vi.fn(),
  useClient: vi.fn(),
  useCreateContainer: vi.fn(),
  createMutate: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useBookings', () => ({ useBookings, useBooking }));
vi.mock('../../hooks/useClients', () => ({ useClients, useClient }));
vi.mock('../../hooks/useContainers', () => ({ useCreateContainer }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const BOOKING_103 = { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING', client_id: 62, client_name: 'WOURI LOGISTICS 11' };
const BOOKING_104 = { id: 104, booking_number: 'ZU1400004', shipping_company: 'MAERSK', client_id: 62, client_name: 'WOURI LOGISTICS 11' };
const BOOKING_103_LABEL = 'ZU1400003 — YANG MING — WOURI LOGISTICS 11';

const notFound = Object.assign(new Error('Réservation introuvable.'), { status: 404 });

// GET /bookings/:id simulé : 103 existe, tout autre id renvoie 404.
function bookingById(id) {
  if (!id) return { data: undefined, isError: false, error: null };
  if (String(id) === '103') return { data: BOOKING_103, isError: false, error: null };
  return { data: undefined, isError: true, error: notFound };
}

function renderPage(search = '') {
  return render(
    <MemoryRouter initialEntries={[`/containers/new${search}`]}>
      <Routes>
        <Route path="/containers/new" element={<ContainerNew />} />
        <Route path="/containers" element={<p>Liste des conteneurs</p>} />
      </Routes>
    </MemoryRouter>
  );
}

function bookingField() {
  return screen.getByRole('combobox', { name: 'Booking' });
}

beforeEach(() => {
  vi.clearAllMocks();
  useBookings.mockReturnValue({
    data: { bookings: [BOOKING_103, BOOKING_104], pagination: { page: 1, limit: 100, total: 2, totalPages: 1 } },
    isLoading: false,
  });
  useBooking.mockImplementation(bookingById);
  useClients.mockReturnValue({ data: { clients: [{ id: 62, name: 'WOURI LOGISTICS 11', code: 'CLI0062' }] }, isFetching: false });
  useClient.mockReturnValue({ data: undefined });
  useCreateContainer.mockReturnValue({ mutate: createMutate, isPending: false });
});

describe('ContainerNew — paramètre ?booking_id', () => {
  it('présélectionne le booking avec ?booking_id=103', async () => {
    renderPage('?booking_id=103');

    await waitFor(() => expect(bookingField()).toHaveValue(BOOKING_103_LABEL));
    expect(useBooking).toHaveBeenCalledWith('103');
    expect(screen.queryByText('Booking introuvable')).not.toBeInTheDocument();
  });

  it('affiche le booking présélectionné même s\'il n\'est pas dans les résultats de recherche', async () => {
    useBookings.mockReturnValue({
      data: { bookings: [BOOKING_104], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } },
      isLoading: false,
    });

    renderPage('?booking_id=103');

    await waitFor(() => expect(bookingField()).toHaveValue(BOOKING_103_LABEL));
  });

  it('laisse le champ vide sans paramètre', () => {
    renderPage();

    expect(bookingField()).toHaveValue('');
    expect(screen.queryByText('Booking introuvable')).not.toBeInTheDocument();
    expect(useBooking).not.toHaveBeenCalledWith(expect.anything());
  });

  it('affiche « Booking introuvable » et laisse le champ vide avec ?booking_id=9999', () => {
    renderPage('?booking_id=9999');

    expect(screen.getByText('Booking introuvable')).toBeInTheDocument();
    expect(bookingField()).toHaveValue('');
    expect(bookingField()).toHaveAccessibleDescription('Booking introuvable');
  });

  it('traite un id mal formé comme introuvable sans appeler l\'API', () => {
    renderPage('?booking_id=abc');

    expect(screen.getByText('Booking introuvable')).toBeInTheDocument();
    expect(useBooking).not.toHaveBeenCalledWith('abc');
  });

  it('envoie le booking présélectionné à la création', async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await waitFor(() => expect(bookingField()).toHaveValue(BOOKING_103_LABEL));

    await user.type(screen.getByLabelText(/numéro de conteneur/i), 'MSCU1234567');
    await user.selectOptions(screen.getByLabelText(/^type/i), '40FT');
    await user.selectOptions(screen.getByLabelText(/^état/i), 'PLEIN');
    await user.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(createMutate).toHaveBeenCalledTimes(1);
    expect(createMutate.mock.calls[0][0]).toMatchObject({
      container_number: 'MSCU1234567',
      type: '40FT',
      state: 'PLEIN',
      booking_id: 103,
    });
  });
});

// Remplit les champs obligatoires, booking présélectionné par ?booking_id=103.
async function fillRequired(user) {
  await waitFor(() => expect(bookingField()).toHaveValue(BOOKING_103_LABEL));
  await user.type(screen.getByLabelText(/numéro de conteneur/i), 'MSCU1234567');
  await user.selectOptions(screen.getByLabelText(/^type/i), '40HC');
  await user.selectOptions(screen.getByLabelText(/^état/i), 'PLEIN');
}

describe('ContainerNew — valeurs du serveur', () => {
  it('propose le type 40HC et les catégories, « Standard » par défaut', () => {
    renderPage();

    expect(screen.getByRole('option', { name: '40HC' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^catégorie/i)).toHaveValue('standard');
    expect(screen.getByRole('option', { name: 'Frigorifique (reefer)' })).toBeInTheDocument();
  });

  it("envoie la catégorie et la date d'arrivée à l'heure de Douala", async () => {
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.selectOptions(screen.getByLabelText(/^catégorie/i), 'reefer');
    fireEvent.change(screen.getByLabelText(/date d'arrivée/i), { target: { value: '2026-10-14T08:30' } });
    await user.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(createMutate.mock.calls[0][0]).toMatchObject({
      type: '40HC',
      category: 'reefer',
      arrival_datetime: '2026-10-14T08:30:00+01:00',
    });
  });
});

describe('ContainerNew — après l’envoi', () => {
  it('confirme la création par un message, puis ouvre la liste', async () => {
    createMutate.mockImplementation((payload, { onSuccess }) => onSuccess({ id: 9, container_number: 'MSCU1234567' }));
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(showToast).toHaveBeenCalledWith('Conteneur « MSCU1234567 » créé.');
    expect(await screen.findByText('Liste des conteneurs')).toBeInTheDocument();
  });

  it("place l'erreur de l'API sous le champ concerné, sans message en double", async () => {
    const message = 'Le numéro de conteneur "MSCU1234567" est déjà utilisé.';
    createMutate.mockImplementation((payload, { onError }) => onError(new Error(message)));
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(screen.getByLabelText(/numéro de conteneur/i)).toHaveAttribute('aria-invalid', 'true');
    expect(showToast).not.toHaveBeenCalled();
  });

  it("affiche en haut du formulaire une erreur qui ne vise aucun champ, jamais un message technique", async () => {
    createMutate.mockImplementation((payload, { onError }) => onError(new Error('')));
    const user = userEvent.setup();
    renderPage('?booking_id=103');
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer le conteneur.');
    expect(showToast).not.toHaveBeenCalled();
  });
});
