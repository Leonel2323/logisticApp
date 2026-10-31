import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import RelatedFiles from '../billing/RelatedFiles';
import LocationProbe from '../../test/LocationProbe';

const { useBillingFiles, refetch } = vi.hoisted(() => ({ useBillingFiles: vi.fn(), refetch: vi.fn() }));
vi.mock('../../hooks/useBilling', () => ({ useBillingFiles }));

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const FILES = [
  {
    id: 3,
    number: 'DEB2600002',
    status: 'facture',
    opened_on: '2026-10-27',
    booking_number: 'DLA7761614',
    client_name: 'Hauts Plateaux Agro SARL',
    actual_total: 240000,
    payment: { status: 'partiel', balance: 35400 },
  },
  { id: 2, number: 'DEB2600001', status: 'ouvert', opened_on: '2026-10-20', booking_number: null, client_name: 'Hauts Plateaux Agro SARL', actual_total: 90000, payment: null },
];
const DATA = {
  billing_files: FILES,
  pagination: { page: 1, limit: 5, total: 7 },
  counts: { total: 7, ouvert: 2, facture: 4, annule: 1 },
  balances: { to_collect: 35400, to_refund: 0 },
};

const mockFiles = (data = DATA, state = {}) =>
  useBillingFiles.mockReturnValue({ data, isLoading: false, isFetching: false, isError: false, error: null, refetch, ...state });

function renderSection(props = {}) {
  return render(
    <MemoryRouter initialEntries={['/clients/308']}>
      <Routes>
        <Route
          path="/clients/:id"
          element={
            <>
              <RelatedFiles filter={{ client_id: 308 }} emptyText="Aucun dossier pour ce client." {...props} />
              <LocationProbe />
            </>
          }
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('fr');
  mockFiles();
});

describe('RelatedFiles — dossiers d’un client ou d’un booking', () => {
  it('asks only the latest files of this client, with what they still owe', () => {
    renderSection();
    const section = screen.getByRole('region', { name: 'Dossiers de facturation' });

    expect(useBillingFiles).toHaveBeenCalledWith({ client_id: 308, page: 1, limit: 5 });
    expect(within(section).getByText('7 dossiers · 2 ouverts · 4 facturés · 1 annulé')).toBeInTheDocument();
    expect(within(section).getByRole('group', { name: /^Reste à encaisser : 35.400.FCFA$/ })).toBeInTheDocument();
    expect(within(section).getByRole('group', { name: /^À rembourser : 0.FCFA$/ })).toBeInTheDocument();
  });

  it('lists each file with its status, its payment and its booking, and opens it keeping the way back', async () => {
    renderSection();
    const section = screen.getByRole('region', { name: 'Dossiers de facturation' });

    const first = within(section).getAllByRole('listitem')[0];
    expect(within(first).getByText('Facturé')).toBeInTheDocument();
    expect(within(first).getByText('Partiellement réglé')).toBeInTheDocument();
    expect(within(first).getByText(hasText('240 000 FCFA'))).toBeInTheDocument();
    expect(within(first).getByText(/DLA7761614/)).toBeInTheDocument();

    await userEvent.click(within(first).getByRole('link', { name: 'Ouvrir le dossier DEB2600002' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/dossiers/3');
    expect(screen.getByTestId('from')).toHaveTextContent('/clients/308');
  });

  it('hides the booking column when the files belong to a booking (it would repeat itself)', () => {
    renderSection({ filter: { booking_id: 1424 }, showBooking: false });
    const first = within(screen.getByRole('region', { name: 'Dossiers de facturation' })).getAllByRole('listitem')[0];
    expect(within(first).queryByText(/DLA7761614/)).not.toBeInTheDocument();
  });

  it('leads to the full filtered list when there are more files than shown', () => {
    renderSection();
    expect(screen.getByRole('link', { name: 'Voir les 7 dossiers' })).toHaveAttribute('href', '/facturation/dossiers?client_id=308');
  });

  it('offers to open a file for this client when allowed', () => {
    renderSection({ newLink: '/facturation/dossiers/nouveau?client_id=308' });
    expect(screen.getByRole('link', { name: 'Nouveau dossier' })).toHaveAttribute('href', '/facturation/dossiers/nouveau?client_id=308');
  });

  it('says when there is no file, without figures', () => {
    mockFiles({ billing_files: [], pagination: { page: 1, limit: 5, total: 0 }, counts: { total: 0, ouvert: 0, facture: 0, annule: 0 }, balances: { to_collect: 0, to_refund: 0 } });
    renderSection();

    expect(screen.getByText('Aucun dossier pour ce client.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Reste à encaisser/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Voir les/ })).not.toBeInTheDocument();
  });

  it('shows a skeleton while loading (never a false zero) and a retry on error', async () => {
    mockFiles(undefined, { isLoading: true });
    const { unmount } = renderSection();
    expect(screen.getByRole('status', { name: 'Chargement des dossiers' })).toBeInTheDocument();
    expect(screen.queryByText(/0 dossier/)).not.toBeInTheDocument();
    unmount();

    mockFiles(undefined, { isError: true, error: new Error('Service indisponible.') });
    renderSection();
    expect(screen.getByText('Service indisponible.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    expect(refetch).toHaveBeenCalled();
  });

  it('speaks English with the interface', async () => {
    await i18n.changeLanguage('en');
    renderSection();
    expect(screen.getByRole('region', { name: 'Billing files' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the 7 files' })).toBeInTheDocument();
    await i18n.changeLanguage('fr');
  });
});
