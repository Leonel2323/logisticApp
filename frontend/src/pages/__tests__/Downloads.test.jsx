import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import Downloads from '../Downloads';
import ExportMenu from '../../components/ExportMenu';

const h = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  getExports: vi.fn(),
  createExport: vi.fn(),
  fetchExportFile: vi.fn(),
  refreshExport: vi.fn(),
  renameExport: vi.fn(),
  deleteExport: vi.fn(),
  downloadBlob: vi.fn(),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));
vi.mock('../../services/exportService', () => ({
  getExports: h.getExports,
  createExport: h.createExport,
  fetchExportFile: h.fetchExportFile,
  refreshExport: h.refreshExport,
  renameExport: h.renameExport,
  deleteExport: h.deleteExport,
}));
vi.mock('../../utils/pdfFiles', () => ({ downloadBlob: h.downloadBlob }));

const NOW = new Date('2026-10-24T10:00:00.000Z');
const ALL = ['bookings:read', 'containers:read', 'clients:read', 'vehicles:read', 'drivers:read', 'fuel:read'];
const EXPORTS = [
  {
    id: 11,
    module: 'bookings',
    format: 'pdf',
    name: 'Bookings - 24/10/2026 11:02',
    filters: { status: 'retard' },
    filters_text: ['Statut : En retard'],
    size_bytes: 9_300,
    row_count: 47,
    generated_at: '2026-10-24T10:02:00.000Z',
    expires_at: '2027-01-22T10:02:00.000Z',
    available: true,
  },
  {
    id: 12,
    module: 'containers',
    format: 'xlsx',
    name: 'Parc complet',
    filters: {},
    filters_text: [],
    size_bytes: 31_000,
    row_count: 517,
    generated_at: '2026-07-31T08:00:00.000Z',
    expires_at: '2026-10-29T08:00:00.000Z',
    available: false,
  },
];

let location;
function Probe() {
  location = useLocation();
  return null;
}

function renderPage({ url = '/telechargements', permissions = ALL } = {}) {
  h.useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="*" element={<Downloads />} />
        </Routes>
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  h.getExports.mockResolvedValue({ exports: EXPORTS, pagination: { page: 1, limit: 10, total: 2, totalPages: 1 } });
  h.fetchExportFile.mockResolvedValue(new Blob(['%PDF']));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const table = () => screen.getByRole('table', { name: 'Vos téléchargements' });
const rowOf = (name) => within(table()).getByRole('rowheader', { name: new RegExp(name) }).closest('tr');

describe('Mes téléchargements — liste', () => {
  it('lists each export: name, format, module, filters in words, rows, date, size and retention', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Mes téléchargements' })).toBeInTheDocument();
    expect(await screen.findByText('2 téléchargements')).toBeInTheDocument();
    const row = rowOf('Bookings - 24/10/2026 11:02');
    expect(row).toHaveTextContent('PDF');
    expect(row).toHaveTextContent('Statut : En retard');
    expect(row).toHaveTextContent('47');
    expect(row).toHaveTextContent('24/10/2026 11:02');
    expect(row).toHaveTextContent('9 Ko');
    expect(row).toHaveTextContent('Expire dans 90 jours');
    const other = rowOf('Parc complet');
    expect(other).toHaveTextContent('Excel');
    expect(other).toHaveTextContent('Aucun filtre : tous les enregistrements');
    expect(within(other).getByText('Expire dans 4 jours')).toHaveClass('text-amber-800');
  });

  it('offers no filter besides the four cards and the search: no module chip, no sort', async () => {
    renderPage();
    await screen.findByText('2 téléchargements');
    expect(screen.queryByRole('group', { name: 'Filtrer par module' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Trier par' })).toBeNull();
    expect(screen.getByRole('searchbox', { name: 'Rechercher un téléchargement' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Vues rapides' })).getAllByRole('button')).toHaveLength(4);
  });

  it('is a page of the profile: a breadcrumb leads back to « Mon profil »', async () => {
    renderPage({ url: '/profil/telechargements' });
    const trail = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(trail).getByRole('link', { name: 'Mon profil' })).toHaveAttribute('href', '/profil');
    expect(within(trail).getByText('Mes téléchargements')).toHaveAttribute('aria-current', 'page');
    await screen.findByText('2 téléchargements');
  });

  it('reads the format, the search and « expire bientôt » from the URL, cleaned, and asks the server for them', async () => {
    renderPage({ url: '/profil/telechargements?format=xlsx&search=%20mois%20&expiring=1' });
    await waitFor(() => expect(h.getExports).toHaveBeenCalledWith({ format: 'xlsx', search: 'mois', expiring: true, page: 1, limit: 10 }));
    expect(screen.getByRole('searchbox', { name: 'Rechercher un téléchargement' })).toHaveValue('mois');
  });

  it('ignores a hand-edited format, or a module or sort of an old link, instead of sending it', async () => {
    renderPage({ url: '/profil/telechargements?format=docx&sort=name&module=bookings&expiring=oui' });
    await waitFor(() => expect(h.getExports).toHaveBeenCalledWith({ page: 1, limit: 10 }));
  });

  it('shows the numbers counted by the server over all the downloads, not over the page', async () => {
    h.getExports.mockResolvedValue({
      exports: EXPORTS,
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
      facets: { by_module: { bookings: 31, containers: 9 }, by_format: { pdf: 30, xlsx: 10 }, expiring: 4, views: { all: 40, xlsx: 10, pdf: 30, expiring: 4 } },
    });
    renderPage();

    const views = within(screen.getByRole('region', { name: 'Vues rapides' }));
    await waitFor(() => expect(views.getAllByRole('button').map((card) => card.getAttribute('aria-label'))).toEqual([
      'Tous : 40 (Excel et PDF)',
      'Excel : 10 (25 % du total)',
      'PDF : 30 (75 % du total)',
      'Expire bientôt : 4 (Dans les 7 prochains jours)',
    ]));
  });

  it('filters with the cards Tous / Excel / PDF / Expire bientôt, one view at a time, kept in the URL', async () => {
    const user = userEvent.setup();
    h.getExports.mockResolvedValue({
      exports: EXPORTS,
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
      facets: { by_module: {}, by_format: {}, expiring: 1, views: { all: 2, xlsx: 1, pdf: 1, expiring: 1 } },
    });
    renderPage({ url: '/profil/telechargements?search=mois&page=2' });
    const card = async (name) => within(await screen.findByRole('region', { name: 'Vues rapides' })).findByRole('button', { name: new RegExp(`^${name} :`) });

    expect(await card('Tous')).toHaveAttribute('aria-pressed', 'true');
    await user.click(await card('Excel'));
    expect(location.search).toBe('?search=mois&format=xlsx');
    await waitFor(() => expect(h.getExports).toHaveBeenLastCalledWith({ format: 'xlsx', search: 'mois', page: 1, limit: 10 }));
    expect(await card('Excel')).toHaveAttribute('aria-pressed', 'true');

    await user.click(await card('Expire bientôt'));
    expect(location.search).toBe('?search=mois&expiring=true');
    await user.click(await card('Expire bientôt'));
    expect(location.search).toBe('?search=mois');
  });

  it('says nothing matches the filters, and clears them from the empty state', async () => {
    const user = userEvent.setup();
    h.getExports.mockResolvedValue({ exports: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 }, facets: { by_module: {}, by_format: {}, expiring: 0 } });
    renderPage({ url: '/profil/telechargements?format=xlsx&search=mois' });

    expect(await screen.findByRole('heading', { name: 'Aucun téléchargement ne correspond' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voir tous les téléchargements' }));
    expect(location.search).toBe('');
  });

  it('invites to export from the modules when there is nothing yet', async () => {
    h.getExports.mockResolvedValue({ exports: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
    renderPage({ permissions: ['bookings:read', 'fuel:read'] });
    expect(await screen.findByRole('heading', { name: 'Aucun téléchargement pour le moment' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bookings' })).toHaveAttribute('href', '/bookings');
    expect(screen.getByRole('link', { name: 'Carburant' })).toHaveAttribute('href', '/fuel');
    expect(screen.queryByRole('link', { name: 'Conteneurs' })).toBeNull();
  });

  it('says so when the list cannot be loaded, with a retry', async () => {
    h.getExports.mockRejectedValue(new Error('Erreur interne du serveur.'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur interne du serveur.');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});

describe('Mes téléchargements — actions', () => {
  it('downloads the file under its name', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('2 téléchargements');
    await user.click(within(rowOf('Bookings')).getByRole('button', { name: 'Télécharger « Bookings - 24/10/2026 11:02 »' }));
    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Bookings - 24-10-2026 11-02.pdf'));
    expect(h.fetchExportFile).toHaveBeenCalledWith(11);
  });

  it('updates with the same filters and the current data', async () => {
    const user = userEvent.setup();
    h.refreshExport.mockResolvedValue({ ...EXPORTS[0], name: 'Bookings - 24/10/2026 11:30' });
    renderPage();
    await screen.findByText('2 téléchargements');
    await user.click(within(rowOf('Bookings')).getByRole('button', { name: /^Mettre à jour/ }));
    await waitFor(() => expect(h.showToast).toHaveBeenCalledWith('« Bookings - 24/10/2026 11:30 » mis à jour avec les données du moment.'));
    expect(h.refreshExport).toHaveBeenCalledWith(11);
  });

  it('explains, before the attempt, why an export of a module no longer readable cannot be downloaded or updated', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('2 téléchargements');
    const row = rowOf('Parc complet');
    expect(row).toHaveTextContent('Module plus accessible avec votre compte');
    const download = within(row).getByRole('button', { name: /^Télécharger/ });
    expect(download).toHaveAttribute('aria-disabled', 'true');
    await user.click(download);
    expect(h.fetchExportFile).not.toHaveBeenCalled();
    // Il reste possible de le renommer ou de le supprimer.
    expect(within(row).getByRole('button', { name: /^Supprimer/ })).not.toHaveAttribute('aria-disabled');
  });

  it('renames: checks the name, trims it, keeps it at the next updates', async () => {
    const user = userEvent.setup();
    h.renameExport.mockResolvedValue({ ...EXPORTS[0], name: 'Retards' });
    renderPage();
    await screen.findByText('2 téléchargements');
    await user.click(within(rowOf('Bookings')).getByRole('button', { name: /^Renommer/ }));
    const dialog = screen.getByRole('dialog', { name: 'Renommer le téléchargement' });
    const input = within(dialog).getByLabelText('Nom');
    expect(input).toHaveValue('Bookings - 24/10/2026 11:02');
    expect(within(dialog).getByText('Le nom choisi est conservé lors des mises à jour.')).toBeInTheDocument();

    await user.clear(input);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Le nom ne peut pas être vide.');
    expect(h.renameExport).not.toHaveBeenCalled();

    await user.type(input, '  Retards  ');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(h.renameExport).toHaveBeenCalledWith(11, 'Retards'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('deletes after confirmation; the module data is not touched', async () => {
    const user = userEvent.setup();
    h.deleteExport.mockResolvedValue({ id: 11 });
    renderPage();
    await screen.findByText('2 téléchargements');
    await user.click(within(rowOf('Bookings')).getByRole('button', { name: /^Supprimer/ }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce téléchargement ?' });
    expect(dialog).toHaveTextContent('Les données du module ne sont pas touchées.');
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(h.deleteExport).toHaveBeenCalledWith(11));
    expect(h.showToast).toHaveBeenCalledWith('« Bookings - 24/10/2026 11:02 » supprimé.');
  });
});

describe('Mes téléchargements — English', () => {
  it('is translated', async () => {
    await act(() => i18n.changeLanguage('en'));
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'My downloads' })).toBeInTheDocument();
    expect(await screen.findByText('2 downloads')).toBeInTheDocument();
    expect(screen.getAllByText('Expires in 90 days').length).toBeGreaterThan(0);
  });
});

describe('ExportMenu', () => {
  function renderMenu(props = {}) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ExportMenu module="bookings" filters={{ status: 'retard', page: 2, limit: 20, search: '' }} {...props} />
        </MemoryRouter>
      </QueryClientProvider>
    );
  }

  it('opens from the keyboard, moves with the arrows, closes with Escape back on the button', async () => {
    const user = userEvent.setup();
    renderMenu();
    const button = screen.getByRole('button', { name: 'Exporter' });
    button.focus();
    await user.keyboard('{ArrowDown}');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([expect.stringMatching(/^PDF/), expect.stringMatching(/^Excel/), 'Mes téléchargements']);
    expect(items[0]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('exports the screen filters without pagination nor empty values, then downloads the file', async () => {
    const user = userEvent.setup();
    h.createExport.mockResolvedValue({ id: 30, name: 'Bookings - 24/10/2026 11:02', format: 'pdf', module: 'bookings' });
    renderMenu();
    await user.click(screen.getByRole('button', { name: 'Exporter' }));
    await user.click(screen.getByRole('menuitem', { name: /PDF/ }));
    await waitFor(() => expect(h.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'Bookings - 24-10-2026 11-02.pdf'));
    expect(h.createExport).toHaveBeenCalledWith({ module: 'bookings', format: 'pdf', filters: { status: 'retard' } });
    expect(h.fetchExportFile).toHaveBeenCalledWith(30);
    expect(h.showToast).toHaveBeenCalledWith('Export prêt : « Bookings - 24/10/2026 11:02 ». Il est aussi dans Mes téléchargements.');
  });
});
