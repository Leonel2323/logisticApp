import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import Invoices from '../Invoices';
import LocationProbe from '../../test/LocationProbe';

const { useInvoices, refetch } = vi.hoisted(() => ({ useInvoices: vi.fn(), refetch: vi.fn() }));

// Le bouton d'export a ses propres tests (ExportMenu).
vi.mock('../../components/ExportMenu', () => ({ default: ({ module }) => <button type="button">{`Exporter ${module}`}</button> }));
vi.mock('../../hooks/useBilling', () => ({ useInvoices }));
vi.mock('../../hooks/useClientSearch', () => ({
  useClientSearch: () => ({ options: [], onSearch: vi.fn(), loading: false, selectedLabel: null }),
}));

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const ROWS = [
  {
    id: 30,
    number: 'SPC2600001',
    kind: 'principale',
    status: 'emise',
    is_specimen: true,
    issued_on: '2026-11-10',
    gross_total: 9940218,
    net_to_pay: 9940218,
    file_id: 4,
    file_number: 'DEB2600004',
    client_id: 7,
    client_code: 'CLI0007',
    client_name: 'KREW',
  },
  {
    id: 31,
    number: 'FAC2700002',
    kind: 'complement_debours',
    status: 'annulee',
    is_specimen: false,
    issued_on: '2027-01-12',
    gross_total: 25000,
    net_to_pay: 25000,
    file_id: 5,
    file_number: 'DEB2700001',
    client_id: 8,
    client_code: 'CLI0008',
    client_name: 'SOCAMAR',
  },
];

function mockList({ rows = ROWS, ...state } = {}) {
  useInvoices.mockReturnValue({
    data: { invoices: rows, pagination: { page: 1, limit: 10, total: rows.length, totalPages: 1 }, counts: { total: 4, emise: 3, annulee: 1 } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function renderPage(entry = '/facturation/factures') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="*" element={<><Invoices /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockList();
});

describe('Invoices — liste des factures', () => {
  it('shows each invoice with its client, file, date, total, status, specimen and kind marks', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Factures' })).toBeInTheDocument();
    expect(screen.getByText('2 factures')).toBeInTheDocument();
    const list = screen.getByTestId('invoices-results');
    expect(within(list).getAllByRole('link', { name: 'Ouvrir la facture SPC2600001' }).length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Spécimen').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Complément de débours').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Annulée').length).toBeGreaterThan(0);
    expect(within(list).getAllByRole('link', { name: 'DEB2600004' })[0]).toHaveAttribute('href', '/facturation/dossiers/4');
    expect(within(list).getAllByText((_, node) => node?.children.length === 0 && plain(node.textContent) === '9 940 218 FCFA').length).toBeGreaterThan(0);
  });

  it('reads clean filters from the URL (unknown values are ignored, never sent)', () => {
    renderPage('/facturation/factures?status=brouillon&kind=principale&specimen=oui&client_id=abc&search=krew');
    expect(useInvoices).toHaveBeenCalledWith({ search: 'krew', kind: 'principale', page: 1, limit: 10 });
  });

  it('filters the series through the URL', async () => {
    renderPage();
    await userEvent.selectOptions(screen.getByLabelText('Série'), 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('specimen=true');
  });

  it('offers the export of the list, for the module of the screen', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Exporter invoices' })).toBeInTheDocument();
  });

  it('shows the filter cards by status with their counts, and applies one through the URL', async () => {
    renderPage('/facturation/factures?status=emise');
    const cards = screen.getByRole('region', { name: 'Filtrer les factures par statut' });
    expect(within(cards).getByRole('button', { name: 'Toutes : 4' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(cards).getByRole('button', { name: 'Émises : 3 (75 % du total)' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(cards).getByRole('button', { name: 'Annulées : 1 (25 % du total)' }));
    expect(screen.getByTestId('location')).toHaveTextContent('status=annulee');
    await userEvent.click(within(cards).getByRole('button', { name: /^Annulées/ }));
    expect(screen.getByTestId('location')).not.toHaveTextContent('status=');
  });

  it('opens an invoice keeping this list as its origin', async () => {
    renderPage('/facturation/factures?status=emise');
    await userEvent.click(screen.getAllByRole('link', { name: 'Ouvrir la facture SPC2600001' })[0]);
    expect(screen.getByTestId('location')).toHaveTextContent('/facturation/factures/30');
    expect(screen.getByTestId('from')).toHaveTextContent('/facturation/factures?status=emise');
  });

  it('explains where an invoice comes from when there is none, and offers no creation', () => {
    mockList({ rows: [] });
    renderPage();
    expect(screen.getByText('Aucune facture n’a encore été émise. Une facture s’émet depuis la fiche d’un dossier.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nouvelle|Créer/ })).not.toBeInTheDocument();
  });

  it('shows a skeleton while loading and an error with a retry', async () => {
    mockList({ isLoading: true, data: undefined });
    const { unmount } = renderPage();
    expect(screen.getByRole('status', { name: 'Chargement des factures' })).toBeInTheDocument();
    unmount();

    mockList({ isError: true, error: new Error('Serveur indisponible.'), data: undefined });
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});
