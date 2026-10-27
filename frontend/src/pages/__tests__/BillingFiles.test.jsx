import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import BillingFiles from '../BillingFiles';
import LocationProbe from '../../test/LocationProbe';

const { useAuth, useBillingFiles, refetch } = vi.hoisted(() => ({ useAuth: vi.fn(), useBillingFiles: vi.fn(), refetch: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../hooks/useBilling', () => ({ useBillingFiles }));
vi.mock('../../hooks/useClientSearch', () => ({
  useClientSearch: () => ({ options: [], onSearch: vi.fn(), loading: false, selectedLabel: null }),
}));

const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const ROWS = [
  {
    id: 4,
    number: 'DEB2600004',
    legacy_ref: 'DEB2500558',
    client_name: 'KREW',
    client_code: 'CLI0007',
    booking_number: 'ZU1400003',
    opened_on: '2026-11-10',
    lines_count: 19,
    pending_count: 2,
    actual_total: 12817093,
    status: 'ouvert',
  },
  {
    id: 3,
    number: 'DEB2600003',
    legacy_ref: null,
    client_name: 'SOCAMAR',
    client_code: 'CLI0002',
    booking_number: null,
    opened_on: '2026-11-09',
    lines_count: 0,
    pending_count: 0,
    actual_total: 0,
    status: 'annule',
  },
];

function mockList({ rows = ROWS, total = rows.length, ...state } = {}) {
  useBillingFiles.mockReturnValue({
    data: { billing_files: rows, pagination: { page: 1, limit: 10, total, totalPages: 1 } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function renderPage(entry = '/facturation/dossiers') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <BillingFiles />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser(['billing:read', 'billing:create']);
  mockList();
});

describe('BillingFiles — liste des dossiers', () => {
  it('shows each file with its client, booking, real total, missing documents and status', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Dossiers' })).toBeInTheDocument();
    expect(screen.getByText('2 dossiers')).toBeInTheDocument();
    const list = screen.getByTestId('billing-files-results');
    expect(within(list).getAllByRole('link', { name: 'Ouvrir le dossier DEB2600004' }).length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Ancien n° DEB2500558').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('2 pièces manquantes').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Aucune ligne').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Sans booking').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Annulé').length).toBeGreaterThan(0);
    expect(within(list).getAllByText((_, node) => node?.textContent && plain(node.textContent) === '12 817 093 FCFA').length).toBeGreaterThan(0);
  });

  it('reads clean filters from the URL (an unknown status is ignored, never sent)', () => {
    renderPage('/facturation/dossiers?status=paye&search=krew&client_id=abc&page=2');

    expect(useBillingFiles).toHaveBeenCalledWith({ search: 'krew', page: 2, limit: 10 });
  });

  it('filters by status through the URL', async () => {
    renderPage();

    await userEvent.selectOptions(screen.getByLabelText('Statut'), 'annule');

    expect(screen.getByTestId('location')).toHaveTextContent('status=annule');
  });

  it('opens a file keeping this list as its origin', async () => {
    renderPage('/facturation/dossiers?status=ouvert');

    await userEvent.click(screen.getAllByRole('link', { name: 'Ouvrir le dossier DEB2600004' })[0]);

    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/dossiers/4');
    expect(screen.getByTestId('from')).toHaveTextContent('/facturation/dossiers?status=ouvert');
  });

  it('offers to open a file to the staff only', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('link', { name: 'Nouveau dossier' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/dossiers/nouveau');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/facturation/dossiers');
  });

  it('hides the creation from a viewer, empty state included', () => {
    asUser(['billing:read']);
    mockList({ rows: [] });
    renderPage();

    expect(screen.queryByRole('link', { name: 'Nouveau dossier' })).not.toBeInTheDocument();
    expect(screen.getByText('Aucun dossier n’a encore été ouvert.')).toBeInTheDocument();
  });

  it('shows a skeleton while loading and an error with a retry', async () => {
    mockList({ isLoading: true, data: undefined });
    const { unmount } = renderPage();
    expect(screen.getByRole('status', { name: 'Chargement des dossiers' })).toBeInTheDocument();
    unmount();

    mockList({ isError: true, error: new Error('Serveur indisponible.'), data: undefined });
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur indisponible.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});
