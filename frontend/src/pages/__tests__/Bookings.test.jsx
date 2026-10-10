import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Bookings from '../Bookings';

// Seuls les hooks de données sont simulés : Table, FilterBar, Pagination,
// StatusBadge et ConfirmDialog sont rendus pour de vrai.
const { useBookings, useDeleteBooking, useShippingCompanies, useClients, deleteMutate, refetch } = vi.hoisted(() => ({
  useBookings: vi.fn(),
  useDeleteBooking: vi.fn(),
  useShippingCompanies: vi.fn(),
  useClients: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock('../../hooks/useBookings', () => ({ useBookings, useDeleteBooking, useShippingCompanies }));
vi.mock('../../hooks/useClients', () => ({ useClients }));

const BOOKINGS = [
  { id: 7, booking_number: 'BK9900001', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-04-01', end_date: '2026-04-15', status: 'retard' },
  { id: 8, booking_number: 'BK9900002', shipping_company: 'MSC', client_id: 6, start_date: '2026-05-01', end_date: null, status: 'en_cours' },
];

function mockList({ bookings = BOOKINGS, total = bookings.length, ...state } = {}) {
  useBookings.mockReturnValue({
    data: { bookings, pagination: { page: 1, limit: 20, total } },
    isLoading: false,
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

function renderPage(path = '/bookings') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/bookings"
          element={
            <>
              <Bookings />
              <LocationDisplay />
            </>
          }
        />
        <Route path="/bookings/new" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

// La page rend le tableau (≥ 1280 px) et les cartes (< 1280 px) ; jsdom
// n'applique pas le CSS, on cible donc le tableau.
const table = () => screen.getByRole('table');
const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  mockList();
  useDeleteBooking.mockReturnValue({ mutate: deleteMutate, isPending: false });
  useShippingCompanies.mockReturnValue({ data: ['MAERSK', 'MSC'] });
  useClients.mockReturnValue({ data: [{ id: 5, name: 'CLIENT ALPHA' }] });
});

describe('Bookings — liste', () => {
  it('shows each booking with its client name, dates and computed status', () => {
    renderPage();

    const rows = within(table()).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('link', { name: 'BK9900001' })).toHaveAttribute('href', '/bookings/7');
    expect(rows[1]).toHaveTextContent('CLIENT ALPHA');
    expect(rows[1]).toHaveTextContent('01/04/2026');
    expect(rows[1]).toHaveTextContent('En retard');
    // Client absent de la liste chargée : identifiant affiché ; pas de date de fin : tiret.
    expect(rows[2]).toHaveTextContent('#6');
    expect(rows[2]).toHaveTextContent('—');
  });

  it('shows the same bookings as cards on smaller screens', () => {
    renderPage();

    expect(screen.getAllByRole('link', { name: 'BK9900001' })).toHaveLength(2);
  });

  it('shows an empty state', () => {
    mockList({ bookings: [] });
    renderPage();

    expect(screen.getAllByText('Aucun booking trouvé.')).toHaveLength(2);
  });

  it('shows the API error with a retry button', async () => {
    const user = userEvent.setup();
    mockList({ isError: true, error: new Error('Erreur interne du serveur.') });
    renderPage();

    expect(screen.getByText('Erreur interne du serveur.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('opens the creation page', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Nouveau booking' }));

    expect(location()).toBe('/bookings/new');
  });
});

describe('Bookings — filtres et pagination (dans l\'URL)', () => {
  it('reads the filters from the URL', () => {
    renderPage('/bookings?status=retard&page=2&limit=50');

    expect(useBookings).toHaveBeenCalledWith({ status: 'retard', page: 2, limit: 50 });
    expect(screen.getByLabelText('Statut')).toHaveValue('retard');
  });

  it('a filter change goes back to page 1', async () => {
    const user = userEvent.setup();
    renderPage('/bookings?page=3');

    await user.selectOptions(screen.getByLabelText('Compagnie maritime'), 'MSC');

    expect(location()).toBe('/bookings?page=1&shipping_company=MSC');
  });

  it('reset clears every filter', async () => {
    const user = userEvent.setup();
    renderPage('/bookings?status=retard&client_id=5');

    await user.click(screen.getByRole('button', { name: 'Réinitialiser' }));

    expect(location()).toBe('/bookings');
  });

  it('pages forward and changes the page size', async () => {
    const user = userEvent.setup();
    mockList({ total: 45 });
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Page suivante' }));
    expect(location()).toBe('/bookings?page=2');

    await user.selectOptions(screen.getByLabelText('Lignes par page'), '50');
    expect(location()).toBe('/bookings?page=1&limit=50');
  });
});

describe('Bookings — suppression', () => {
  async function openDelete(user) {
    await user.click(within(table()).getAllByRole('button', { name: 'Supprimer' })[0]);
    return screen.getByRole('dialog', { name: 'Supprimer ce booking ?' });
  }

  it('asks for confirmation before deleting', async () => {
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDelete(user);
    expect(dialog).toHaveTextContent('BK9900001');
    expect(deleteMutate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(deleteMutate).toHaveBeenCalledWith(7, expect.any(Object));
  });

  it('closes the dialog once deleted', async () => {
    const user = userEvent.setup();
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage();

    const dialog = await openDelete(user);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the API reason when deletion is refused (409)', async () => {
    const user = userEvent.setup();
    deleteMutate.mockImplementation((id, { onError }) =>
      onError(new Error('Impossible de supprimer cette réservation : 2 conteneur(s) non traité(s).'))
    );
    renderPage();

    const dialog = await openDelete(user);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('2 conteneur(s) non traité(s)');
  });

  it('cancels without deleting', async () => {
    const user = userEvent.setup();
    renderPage();

    const dialog = await openDelete(user);
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteMutate).not.toHaveBeenCalled();
  });
});
