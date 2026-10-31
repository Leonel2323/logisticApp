import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ClientDetail from '../ClientDetail';
import LocationProbe from '../../test/LocationProbe';

// Hooks de données, auth et toast simulés ; Table, StatusBadge, Loader,
// Pagination et ConfirmDialog sont rendus pour de vrai.
const { useClient, useDeleteClient, useBookings, deleteMutate, refetch, useAuth, showToast } = vi.hoisted(() => ({
  useClient: vi.fn(),
  useDeleteClient: vi.fn(),
  useBookings: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useClients', () => ({ useClient, useDeleteClient }));
vi.mock('../../hooks/useBookings', () => ({ useBookings }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
// La section des dossiers a ses propres tests : ici, ce que la fiche lui confie.
vi.mock('../../components/billing/RelatedFiles', () => ({
  default: ({ filter, newLink, emptyText }) => (
    <section aria-label="dossiers du client">
      {JSON.stringify(filter)} · {newLink ?? 'sans création'} · {emptyText}
    </section>
  ),
}));

const ADMIN = ['clients:read', 'clients:update', 'clients:delete', 'bookings:read'];
const SUPERVISOR = ['clients:read', 'clients:update', 'bookings:read'];
const VIEWER = ['clients:read', 'bookings:read'];
function asUser(permissions = ADMIN) {
  useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
}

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
  street: 'Rue Joss, Bonanjo',
  created_at: '2026-04-01T08:00:00.000Z',
  bookings_count: 0,
};

const BOOKINGS = [
  { id: 101, booking_number: 'BK9900001', shipping_company: 'MAERSK', start_date: '2026-04-01', end_date: '2026-04-15', status: 'retard' },
  { id: 102, booking_number: 'BK9900002', shipping_company: 'MSC', start_date: '2026-05-01', end_date: null, status: 'en_cours' },
];

function mockClient(state = {}) {
  useClient.mockReturnValue({ data: CLIENT, isLoading: false, isError: false, error: null, refetch, ...state });
}

function mockBookings({ bookings = BOOKINGS, total = bookings.length, ...state } = {}) {
  useBookings.mockReturnValue({
    data: { bookings, pagination: { page: 1, limit: 10, total } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPage(entry = '/clients/7') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/clients/:id" element={<ClientDetail />} />
        <Route path="/clients" element={<LocationDisplay />} />
        <Route path="/clients/:id/edit" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;
const bookingsTable = () => within(screen.getByRole('region', { name: /Bookings/ })).getByRole('table');

beforeEach(() => {
  vi.clearAllMocks();
  mockClient();
  mockBookings();
  useDeleteClient.mockReturnValue({ mutate: deleteMutate, isPending: false });
  asUser();
});

describe('ClientDetail — fiche', () => {
  it('loads the client of the URL and its bookings', () => {
    renderPage();

    expect(useClient).toHaveBeenCalledWith('7');
    expect(useBookings).toHaveBeenCalledWith(expect.objectContaining({ client_id: '7', page: 1, limit: 10 }));
  });

  it('shows the name as page title with code and type', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'PULLMAN TRANSIT' })).toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(header).toHaveTextContent('CLI0007');
    expect(header).toHaveTextContent('Intermédiaire');
  });

  it('shows the contact details as call and mail links', () => {
    renderPage();

    expect(screen.getByRole('link', { name: '+237 6 99 00 11 22' })).toHaveAttribute('href', 'tel:+237699001122');
    expect(screen.getByRole('link', { name: '+237 6 77 00 11 22' })).toHaveAttribute('href', 'tel:+237677001122');
    expect(screen.getByRole('link', { name: 'contact@pullman.cm' })).toHaveAttribute('href', 'mailto:contact@pullman.cm');
  });

  it('shows the full address with a map link', () => {
    renderPage();

    const address = screen.getByTestId('client-address');
    expect(address).toHaveTextContent('Rue Joss, Bonanjo');
    expect(address).toHaveTextContent('Douala, Littoral');
    expect(address).toHaveTextContent('Cameroun');
    const map = screen.getByRole('link', { name: /Voir sur la carte/ });
    expect(map).toHaveAttribute('href', expect.stringContaining('google.com/maps/search/?api=1&query=Rue%20Joss'));
    expect(map).toHaveAttribute('target', '_blank');
    expect(map).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('says what is missing instead of leaving blanks', () => {
    mockClient({ data: { ...CLIENT, phone: null, phone_2: null, email: null, street: null, city: null, region: null, country: null } });
    renderPage();

    expect(screen.getByText('Aucun téléphone')).toBeInTheDocument();
    expect(screen.getByText('Aucun e-mail')).toBeInTheDocument();
    expect(screen.getByText('Aucune adresse')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Voir sur la carte/ })).not.toBeInTheDocument();
  });

  it('shows a busy skeleton while the client loads', () => {
    mockClient({ data: undefined, isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement du client' })).toHaveAttribute('aria-busy', 'true');
  });
});

describe('ClientDetail — client introuvable ou erreur', () => {
  it('explains that the client does not exist (404) with a way back', async () => {
    mockClient({ data: undefined, isError: true, error: Object.assign(new Error('Client introuvable.'), { status: 404 }) });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Client introuvable' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Retour à la liste' }));
    expect(location()).toBe('/clients');
  });

  it('does not call the API for a malformed id', () => {
    mockClient({ data: undefined });
    renderPage('/clients/abc');

    expect(useClient).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Client introuvable' })).toBeInTheDocument();
  });

  it('offers to retry on another error', async () => {
    mockClient({ data: undefined, isError: true, error: Object.assign(new Error('Erreur interne du serveur.'), { status: 500 }) });
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Impossible de charger ce client' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('does not call the API for an id beyond the database range', () => {
    mockClient({ data: undefined });
    renderPage('/clients/99999999999');

    expect(useClient).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Client introuvable' })).toBeInTheDocument();
  });
});

describe('ClientDetail — navigation', () => {
  it('goes back to the list the user came from, filters included', async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/clients/7', state: { from: '/clients?type=intermediaire&page=2' } }]}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/clients" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(location()).toBe('/clients?type=intermediaire&page=2');
  });

  it('opens the edit page', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(location()).toBe('/clients/7/edit');
  });
});

describe('ClientDetail — bookings', () => {
  it('lists number (link), company, dates and computed status', () => {
    renderPage();

    const rows = within(bookingsTable()).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('link', { name: 'BK9900001' })).toHaveAttribute('href', '/bookings/101');
    expect(rows[1]).toHaveTextContent('MAERSK');
    expect(rows[1]).toHaveTextContent('01/04/2026');
    expect(rows[1]).toHaveTextContent('15/04/2026');
    expect(rows[1]).toHaveTextContent('En retard');
    expect(rows[2]).toHaveTextContent('—');
  });

  it('shows the same bookings as cards on small screens', () => {
    renderPage();

    expect(screen.getAllByRole('link', { name: 'BK9900001' })).toHaveLength(2);
  });

  it('shows the number of bookings', () => {
    mockBookings({ total: 12 });
    renderPage();

    expect(within(screen.getByRole('region', { name: /Bookings/ })).getByText('12 bookings')).toBeInTheDocument();
  });

  it('keeps one live region for the count, so a new total is announced', () => {
    mockBookings({ bookings: [], data: undefined, isLoading: true });
    const { rerender } = renderPage();
    const region = screen.getByTestId('bookings-count');
    expect(region).toHaveAttribute('aria-live', 'polite');

    mockBookings({ total: 3 });
    rerender(
      <MemoryRouter initialEntries={['/clients/7']}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('bookings-count')).toHaveTextContent('3 bookings');
  });

  it('filters the bookings by status and goes back to the first page', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'En retard' }));

    expect(screen.getByRole('button', { name: 'En retard' })).toHaveAttribute('aria-pressed', 'true');
    expect(useBookings).toHaveBeenLastCalledWith({ client_id: '7', status: 'retard', page: 1, limit: 10 });
  });

  it('pages through the bookings', async () => {
    mockBookings({ total: 25 });
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: /suivant/i }));

    expect(useBookings).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });

  it('uses the Loader while the bookings load', () => {
    mockBookings({ bookings: [], data: undefined, isLoading: true });
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Chargement des bookings…');
  });

  it('has an empty state, worded according to the filter', async () => {
    mockBookings({ bookings: [] });
    renderPage();

    expect(screen.getByText('Aucun booking pour ce client.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clôturés' }));
    expect(screen.getByText('Aucun booking clôturé pour ce client.')).toBeInTheDocument();
  });

  it('shows the bookings error with a retry button', async () => {
    mockBookings({ data: undefined, isError: true, error: new Error('Erreur interne du serveur.') });
    renderPage();

    const region = screen.getByRole('region', { name: /Bookings/ });
    expect(within(region).getByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    await userEvent.click(within(region).getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('ClientDetail — actions selon les droits', () => {
  it('offers to create a booking for this client to who can', async () => {
    asUser([...ADMIN, 'bookings:create']);
    render(
      <MemoryRouter initialEntries={['/clients/7']}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/bookings/new" element={<p data-testid="location">{'/bookings/new'}</p>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('link', { name: 'Nouveau booking' })).toHaveAttribute('href', '/bookings/new?client_id=7');
  });

  it('does not offer it without the right', () => {
    renderPage();

    expect(screen.queryByRole('link', { name: 'Nouveau booking' })).not.toBeInTheDocument();
  });

  it('supervisor can edit but not delete', () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(screen.getByRole('link', { name: 'Modifier' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('viewer only reads', () => {
    asUser(VIEWER);
    renderPage();

    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });
});

describe('ClientDetail — suppression', () => {
  it('is blocked, with the reason in plain words, when bookings are linked', () => {
    mockClient({ data: { ...CLIENT, bookings_count: 3 } });
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText('Suppression impossible : 3 bookings sont liés à ce client.')).toBeInTheDocument();
  });

  it('explains that deleted bookings still block the deletion (none active)', () => {
    mockClient({ data: { ...CLIENT, bookings_count: 1, deleted_bookings_count: 1 } });
    mockBookings({ bookings: [] });
    renderPage();

    expect(screen.getByText('Suppression impossible : 1 booking supprimé reste lié à ce client (historique conservé).')).toBeInTheDocument();
    expect(screen.getByText('Aucun booking actif pour ce client.')).toBeInTheDocument();
    expect(screen.getByText('1 booking supprimé est conservé pour l’historique.')).toBeInTheDocument();
  });

  it('mentions the deleted ones among the linked bookings', () => {
    mockClient({ data: { ...CLIENT, bookings_count: 3, deleted_bookings_count: 2 } });
    renderPage();

    expect(screen.getByText('Suppression impossible : 3 bookings sont liés à ce client, dont 2 supprimés.')).toBeInTheDocument();
  });

  it('uses the singular for one linked booking', () => {
    mockClient({ data: { ...CLIENT, bookings_count: 1 } });
    renderPage();

    expect(screen.getByText('Suppression impossible : 1 booking est lié à ce client.')).toBeInTheDocument();
  });

  it('asks for confirmation, then deletes, confirms with a toast and returns to the list it came from', async () => {
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    render(
      <MemoryRouter initialEntries={[{ pathname: '/clients/7', state: { from: '/clients?type=intermediaire' } }]}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/clients" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce client ?' });
    expect(dialog).toHaveTextContent('PULLMAN TRANSIT');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(7, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Client « PULLMAN TRANSIT » supprimé.');
    expect(location()).toBe('/clients?type=intermediaire');
  });

  it('keeps the dialog open with the reason when the server refuses (containers, sales…)', async () => {
    deleteMutate.mockImplementation((id, { onError }) =>
      onError(new Error('Impossible de supprimer le client "PULLMAN TRANSIT" : 2 conteneur(s) associé(s).'))
    );
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('2 conteneur(s) associé(s)');
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('ClientDetail — formulaires ouverts d’ici : « Annuler » y ramène', () => {
  function renderWithForms() {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/clients/7', state: { from: '/clients?type=imp_exp' } }]}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/clients/:id/edit" element={<LocationProbe />} />
          <Route path="/bookings/new" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('Modifier : retour à cette fiche, liste d’origine conservée', async () => {
    renderWithForms();

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(screen.getByTestId('return-to')).toHaveTextContent('/clients/7');
    expect(screen.getByTestId('from')).toHaveTextContent('/clients?type=imp_exp');
  });

  it('Nouveau booking : retour à cette fiche client', async () => {
    asUser([...ADMIN, 'bookings:create']);
    renderWithForms();

    await userEvent.click(screen.getByRole('link', { name: 'Nouveau booking' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/new?client_id=7');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/clients/7');
  });
});

describe('ClientDetail — retour vers la page d’origine', () => {
  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/clients/7', state }]}>
        <Routes>
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/bookings/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from a booking: « Retour au booking » with that booking’s own origin; the breadcrumb stays on the list', async () => {
    renderFrom({ from: '/bookings/101', fromState: { from: '/bookings?status=retard' } });

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/clients');
    await userEvent.click(screen.getByRole('link', { name: 'Retour au booking' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/101');
    expect(screen.getByTestId('from')).toHaveTextContent('/bookings?status=retard');
  });

  it('a booking of the client brings back to this client', async () => {
    renderFrom({ from: '/clients?type=imp_exp' });

    await userEvent.click(within(bookingsTable()).getByRole('link', { name: 'BK9900001' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/101');
    expect(screen.getByTestId('from')).toHaveTextContent('/clients/7');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/clients?type=imp_exp' });
  });
});

describe('ClientDetail — identité légale', () => {
  it('shows the NIU, RCCM and CNI in the contact card', () => {
    mockClient({ data: { ...CLIENT, niu: 'M012345678901A', rccm: 'RC/DLA/2015/B/1234', cni_number: null } });
    renderPage();

    const legal = screen.getByTestId('client-legal');
    expect(legal).toHaveTextContent('M012345678901A');
    expect(legal).toHaveTextContent('RC/DLA/2015/B/1234');
  });

  it('says the legal identity is missing, and when it will be required', () => {
    mockClient({ data: { ...CLIENT, niu: null, rccm: null, cni_number: null } });
    renderPage();

    expect(screen.getByText('Non renseignée : exigée à l’émission d’une facture.')).toBeInTheDocument();
  });
});

describe('ClientDetail — dossiers de facturation', () => {
  it('shows the billing files of this client to whoever reads billing, with a shortcut to open one', () => {
    asUser([...ADMIN, 'billing:read', 'billing:create']);
    renderPage();

    expect(screen.getByRole('region', { name: 'dossiers du client' })).toHaveTextContent(
      '{"client_id":"7"} · /facturation/dossiers/nouveau?client_id=7 · Aucun dossier de facturation pour ce client.'
    );
  });

  it('offers no shortcut without the right to open a file, and no section without billing', () => {
    asUser([...ADMIN, 'billing:read']);
    const { unmount } = renderPage();
    expect(screen.getByRole('region', { name: 'dossiers du client' })).toHaveTextContent('sans création');
    unmount();

    asUser(ADMIN);
    renderPage();
    expect(screen.queryByRole('region', { name: 'dossiers du client' })).not.toBeInTheDocument();
  });
});
