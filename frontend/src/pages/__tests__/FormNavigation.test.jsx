import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LocationProbe from '../../test/LocationProbe';
import ClientNew from '../ClientNew';
import ClientEdit from '../ClientEdit';
import BookingNew from '../BookingNew';
import BookingEdit from '../BookingEdit';
import ContainerNew from '../ContainerNew';

// Règle commune des formulaires : création réussie → page propriétaire ;
// modification réussie → fiche ; annulation → page déclencheur (sinon page par défaut).
const hooks = vi.hoisted(() => ({
  useCreateClient: vi.fn(),
  useUpdateClient: vi.fn(),
  useClient: vi.fn(),
  useClients: vi.fn(),
  useCreateBooking: vi.fn(),
  useUpdateBooking: vi.fn(),
  useBooking: vi.fn(),
  useBookings: vi.fn(),
  useShippingCompanies: vi.fn(),
  useClientSearch: vi.fn(),
  useCreateContainer: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useClients', () => ({
  useCreateClient: hooks.useCreateClient,
  useUpdateClient: hooks.useUpdateClient,
  useClient: hooks.useClient,
  useClients: hooks.useClients,
}));
vi.mock('../../hooks/useBookings', () => ({
  useCreateBooking: hooks.useCreateBooking,
  useUpdateBooking: hooks.useUpdateBooking,
  useBooking: hooks.useBooking,
  useBookings: hooks.useBookings,
  useShippingCompanies: hooks.useShippingCompanies,
  useReadBookingDocument: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
}));
vi.mock('../../hooks/useClientSearch', () => ({ useClientSearch: hooks.useClientSearch }));
vi.mock('../../hooks/useContainers', () => ({ useCreateContainer: hooks.useCreateContainer }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: hooks.showToast }) }));

const CLIENT = { id: 7, code: 'CLI0007', name: 'PULLMAN', type: 'imp_exp', phone: null, phone_2: null, email: null, country: 'Cameroun', region: null, city: null, street: null };
const BOOKING = { id: 9, booking_number: 'BK0009', shipping_company: 'MSC', client_id: 7, client_name: 'PULLMAN', start_date: '2026-10-01', end_date: null, planned_quantity: 4 };

beforeEach(() => {
  vi.clearAllMocks();
  hooks.useCreateClient.mockReturnValue({ mutateAsync: vi.fn(async (data) => ({ id: 53, code: 'CLI0053', ...data })) });
  hooks.useUpdateClient.mockReturnValue({ mutateAsync: vi.fn(async ({ data }) => ({ ...CLIENT, ...data })) });
  hooks.useClient.mockReturnValue({ data: CLIENT, isLoading: false, isError: false, isFetchedAfterMount: true, refetch: vi.fn() });
  hooks.useClients.mockReturnValue({ data: { clients: [] }, isFetching: false });
  hooks.useCreateBooking.mockReturnValue({ mutateAsync: vi.fn(async (data) => ({ id: 99, booking_number: 'BK0001', ...data })) });
  hooks.useUpdateBooking.mockReturnValue({ mutateAsync: vi.fn(async ({ data }) => ({ ...BOOKING, ...data })) });
  hooks.useBooking.mockReturnValue({ data: BOOKING, isLoading: false, isError: false, isFetchedAfterMount: true, refetch: vi.fn() });
  hooks.useBookings.mockReturnValue({ data: { bookings: [] }, isFetching: false });
  hooks.useShippingCompanies.mockReturnValue({ data: ['MSC'] });
  hooks.useClientSearch.mockReturnValue({ options: [], loading: false, onSearch: vi.fn(), selectedLabel: 'PULLMAN' });
  hooks.useCreateContainer.mockReturnValue({ mutateAsync: vi.fn(async (data) => ({ id: 1, ...data })) });
});

function renderForm(path, element, entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path={path} element={element} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = async () => (await screen.findByTestId('location')).textContent;
const fromState = () => screen.getByTestId('from').textContent;
const cancel = () => userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

// Page déclencheur : la fiche du client 7, ouverte depuis une liste filtrée.
const FROM_CLIENT = { returnTo: { to: '/clients/7', state: { from: '/clients?type=imp_exp' } } };

describe('Création réussie → page propriétaire de ce qui a été créé', () => {
  it('client → sa fiche', async () => {
    renderForm('/clients/new', <ClientNew />, '/clients/new');
    await userEvent.type(screen.getByLabelText(/^Nom/), 'SOCAMAR');
    await userEvent.selectOptions(screen.getByLabelText(/^Catégorie/), 'imp_exp');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le client' }));

    expect(await location()).toBe('/clients/53');
  });

  it('booking (même ouvert depuis une fiche client) → sa fiche', async () => {
    renderForm('/bookings/new', <BookingNew />, { pathname: '/bookings/new', search: '?client_id=7', state: FROM_CLIENT });
    await userEvent.type(screen.getByLabelText(/^N° de booking/), 'ZU1400003');
    await userEvent.type(screen.getByRole('combobox', { name: 'Compagnie maritime' }), 'MSC');
    await userEvent.keyboard('{Enter}');
    await userEvent.type(screen.getByLabelText(/^Date de début/), '2026-10-01');
    await userEvent.type(screen.getByLabelText(/^Date de fin/), '2026-10-31');
    await userEvent.type(screen.getByLabelText(/^Conteneurs prévus/), '4');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(await location()).toBe('/bookings/99');
  });

  it('conteneur (même ouvert depuis une fiche booking) → sa fiche', async () => {
    renderForm('/containers/new', <ContainerNew />, {
      pathname: '/containers/new',
      search: '?booking_id=9',
      state: { returnTo: { to: '/bookings/9', state: null } },
    });
    await userEvent.type(screen.getByLabelText(/numéro de conteneur/i), 'MSCU1234567');
    await userEvent.selectOptions(screen.getByLabelText(/^type/i), '40FT');
    await userEvent.selectOptions(screen.getByLabelText(/^état/i), 'PLEIN');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le conteneur' }));

    expect(await location()).toBe('/containers/1');
  });
});

describe('Annulation → page déclencheur, telle qu’on l’a quittée', () => {
  it('booking ouvert depuis la fiche client → retour à la fiche client, filtres de sa liste conservés', async () => {
    renderForm('/bookings/new', <BookingNew />, { pathname: '/bookings/new', search: '?client_id=7', state: FROM_CLIENT });

    await cancel();

    expect(await location()).toBe('/clients/7');
    expect(fromState()).toBe('/clients?type=imp_exp');
  });

  it('conteneur ouvert depuis la fiche booking → retour à la fiche booking (les deux boutons Annuler)', async () => {
    const entry = { pathname: '/containers/new', search: '?booking_id=9', state: { returnTo: { to: '/bookings/9', state: null } } };
    const { unmount } = renderForm('/containers/new', <ContainerNew />, entry);
    await cancel();
    expect(await location()).toBe('/bookings/9');
    unmount();

    renderForm('/containers/new', <ContainerNew />, entry);
    const buttons = screen.getAllByRole('button', { name: 'Annuler' });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(await location()).toBe('/bookings/9');
  });

  it('client ouvert depuis une liste filtrée → retour à cette liste', async () => {
    renderForm('/clients/new', <ClientNew />, { pathname: '/clients/new', state: { returnTo: { to: '/clients?type=intermediaire&page=2', state: null } } });

    await cancel();

    expect(await location()).toBe('/clients?type=intermediaire&page=2');
  });

  it('modification ouverte depuis la liste → retour à la liste (et non à la fiche)', async () => {
    renderForm('/bookings/:id/edit', <BookingEdit />, {
      pathname: '/bookings/9/edit',
      state: { from: '/bookings?status=retard', returnTo: { to: '/bookings?status=retard', state: null } },
    });

    await cancel();

    expect(await location()).toBe('/bookings?status=retard');
  });

  it('abandon d’une saisie confirmé → page déclencheur aussi', async () => {
    renderForm('/clients/:id/edit', <ClientEdit />, { pathname: '/clients/7/edit', state: { returnTo: { to: '/clients?page=3', state: null } } });

    await userEvent.type(screen.getByLabelText('Ville'), 'Douala');
    await cancel();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abandonner' }));

    expect(await location()).toBe('/clients?page=3');
  });
});

describe('Ouverture directe (sans page déclencheur) → page par défaut', () => {
  it.each([
    ['/clients/new', <ClientNew key="c" />, '/clients/new', '/clients'],
    ['/bookings/new', <BookingNew key="b" />, '/bookings/new', '/bookings'],
    ['/clients/:id/edit', <ClientEdit key="ce" />, '/clients/7/edit', '/clients/7'],
    ['/bookings/:id/edit', <BookingEdit key="be" />, '/bookings/9/edit', '/bookings/9'],
  ])('%s → %s', async (path, element, entry, expected) => {
    renderForm(path, element, entry);

    await cancel();

    expect(await location()).toBe(expected);
  });

  it('conteneur → la liste des conteneurs', async () => {
    renderForm('/containers/new', <ContainerNew />, '/containers/new');

    await cancel();

    expect(await location()).toBe('/containers');
  });
});

describe('Modification réussie → fiche de l’élément, origine de liste conservée', () => {
  it('booking modifié depuis la liste filtrée → sa fiche, dont le « Retour à la liste » garde les filtres', async () => {
    renderForm('/bookings/:id/edit', <BookingEdit />, {
      pathname: '/bookings/9/edit',
      state: { from: '/bookings?status=retard', returnTo: { to: '/bookings?status=retard', state: null } },
    });

    await userEvent.clear(screen.getByLabelText(/^Date de fin/));
    await userEvent.type(screen.getByLabelText(/^Date de fin/), '2026-10-31');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(await location()).toBe('/bookings/9');
    expect(fromState()).toBe('/bookings?status=retard');
  });
});

describe('Modification ouverte depuis une fiche elle-même ouverte d’ailleurs : toute l’origine est gardée', () => {
  // Booking 9 ouvert depuis la fiche du client 7 (elle-même ouverte depuis la liste filtrée), puis « Modifier ».
  const FROM_CLIENT_DETAIL = {
    pathname: '/bookings/9/edit',
    state: {
      from: '/clients/7',
      fromState: { from: '/clients?type=imp_exp' },
      returnTo: { to: '/bookings/9', state: { from: '/clients/7', fromState: { from: '/clients?type=imp_exp' } } },
    },
  };

  it('saved → the detail still knows it comes from the client (and the client from its list)', async () => {
    renderForm('/bookings/:id/edit', <BookingEdit />, FROM_CLIENT_DETAIL);

    await userEvent.clear(screen.getByLabelText(/^Date de fin/));
    await userEvent.type(screen.getByLabelText(/^Date de fin/), '2026-10-31');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(await location()).toBe('/bookings/9');
    expect(fromState()).toBe('/clients/7');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/clients?type=imp_exp' });
  });

  it('the breadcrumb: the module list (never the client page), and the detail with its origin', async () => {
    renderForm('/bookings/:id/edit', <BookingEdit />, FROM_CLIENT_DETAIL);
    const breadcrumb = screen.getByRole('navigation', { name: "Fil d'Ariane" });

    expect(within(breadcrumb).getByRole('link', { name: 'Bookings' })).toHaveAttribute('href', '/bookings');
    await userEvent.click(within(breadcrumb).getByRole('link', { name: 'BK0009' }));

    expect(await location()).toBe('/bookings/9');
    expect(fromState()).toBe('/clients/7');
  });

  it('same for a client edited from a booking', async () => {
    renderForm('/clients/:id/edit', <ClientEdit />, {
      pathname: '/clients/7/edit',
      state: { from: '/bookings/9', fromState: { from: '/bookings?status=retard' }, returnTo: { to: '/clients/7', state: null } },
    });

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/clients');
    await userEvent.click(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'PULLMAN' }));

    expect(await location()).toBe('/clients/7');
    expect(fromState()).toBe('/bookings/9');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/bookings?status=retard' });
  });
});
