import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import Dashboard from '../Dashboard';

const h = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getDashboardOverview: vi.fn(),
  getDashboardAlerts: vi.fn(),
  getDashboardActivity: vi.fn(),
  getBookings: vi.fn(),
  getContainers: vi.fn(),
  getClients: vi.fn(),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../services/dashboardService', () => ({
  getDashboardOverview: h.getDashboardOverview,
  getDashboardAlerts: h.getDashboardAlerts,
  getDashboardActivity: h.getDashboardActivity,
}));
vi.mock('../../services/bookingService', () => ({ getBookings: h.getBookings }));
vi.mock('../../services/containerService', () => ({ getContainers: h.getContainers }));
vi.mock('../../services/clientService', () => ({ getClients: h.getClients }));

const ROLES = {
  admin: ['bookings:read', 'bookings:create', 'bookings:update', 'containers:read', 'containers:create', 'containers:update', 'containers:update_any', 'clients:read', 'clients:create', 'movements:read'],
  operator: ['bookings:read', 'containers:read', 'containers:create', 'containers:update', 'clients:read', 'movements:read'],
  viewer: ['bookings:read', 'containers:read', 'clients:read', 'movements:read'],
};

function series(days) {
  const buckets = Array.from({ length: days }, (_, index) => {
    const day = new Date(Date.UTC(2026, 8, 25 + index)).toISOString().slice(0, 10);
    return { key: day, start: day, end: day };
  });
  const entrees = buckets.map((_, index) => (index === 10 ? 185 : index % 7 === 0 ? 1 : 0));
  const sorties = buckets.map((_, index) => (index === 24 ? 2 : 0));
  return { unit: 'day', buckets, entrees, sorties };
}

const OVERVIEW = {
  period: { date_from: '2026-09-25', date_to: '2026-10-24', days: 30 },
  previous_period: { date_from: '2026-08-26', date_to: '2026-09-24', days: 30 },
  as_of: '2026-10-24',
  last_updated: '2026-10-24T10:02:00.000Z',
  unavailable: [],
  bookings: {
    total: 115,
    actifs: 107,
    par_statut: { en_attente: 40, en_cours: 20, retard: 47, cloture: 8 },
    conteneurs_restants: 330,
    conteneurs_en_retard: 120,
    crees: { current: 12, previous: 8 },
    clotures: { current: 2, previous: 0 },
  },
  containers: {
    total: 517,
    par_statut: { en_attente: 323, en_cours: 0, traite: 194 },
    sur_parc: {
      total: 323,
      par_type: { '40HC': { PLEIN: 0, VIDE: 0 }, '40FT': { PLEIN: 91, VIDE: 17 }, '20FT': { PLEIN: 95, VIDE: 16 }, '10FT': { PLEIN: 88, VIDE: 16 } },
      sejour_moyen_jours: 106.8,
      sejour_max_jours: 499,
    },
    plus_anciens: [{ id: 829, container_number: 'ZKUM00329', type: '10FT', state: 'PLEIN', client_name: 'MUNGO IMPORT EXPORT 17', days_on_yard: 499 }],
  },
  movements: {
    entrees: { current: 192, previous: 40 },
    sorties: { current: 12, previous: 15 },
    annulations: { current: 3, previous: 0 },
    series: series(30),
    sejour_sorties: { count: 12, moyenne_jours: 22.1, mediane_jours: 5.7, reconstitues: 12 },
  },
  clients: {
    total: 52,
    actifs: { current: 21, previous: 18 },
    top: [{ id: 90, name: 'CIMENCAM 39', type: 'imp_exp', entrees: 20, sorties: 0, sur_parc: 20, bookings_actifs: 3, bookings_retard: 1 }],
  },
};

const ALERTS = {
  as_of: '2026-10-24',
  last_updated: '2026-10-24T10:02:00.000Z',
  unavailable: [],
  total: 80,
  alerts: [
    {
      key: 'bookings_en_retard',
      severity: 'critical',
      count: 47,
      items: [
        { id: 9, booking_number: 'BK-9', client_name: 'ALPHA', end_date: '2026-10-14', remaining: 4, days_late: 10 },
        { id: 10, booking_number: 'BK-10', client_name: null, end_date: '2026-10-20', remaining: 1, days_late: 4 },
        { id: 11, booking_number: 'BK-11', client_name: 'BETA', end_date: '2026-10-21', remaining: 2, days_late: 3 },
        { id: 12, booking_number: 'BK-12', client_name: 'BETA', end_date: '2026-10-22', remaining: 2, days_late: 2 },
      ],
    },
    { key: 'bookings_echeance_proche', severity: 'high', count: 4, items: [{ id: 158, booking_number: 'DK1400058', client_name: 'CIMENCAM 39', end_date: '2026-10-24', remaining: 9, days_left: 0 }] },
    { key: 'sorties_a_finaliser', severity: 'high', count: 0, items: [] },
    { key: 'bookings_sans_echeance', severity: 'medium', count: 25, items: [{ id: 121, booking_number: 'DK1400021', client_name: 'MUNGO', remaining: 4 }] },
    { key: 'bookings_surcharges', severity: 'medium', count: 0, items: [] },
    { key: 'conteneurs_sans_client', severity: 'medium', count: 4, items: [{ id: 1003, container_number: 'TOASTCHK01', booking_number: 'ZU1400099' }] },
  ],
};

const ACTIVITY = {
  last_updated: '2026-10-24T10:02:00.000Z',
  unavailable: [],
  derniers_mouvements: [
    { id: 205, container_id: 1024, container_number: 'MSX232323', movement_type: 'OUT', movement_datetime: '2026-10-19T17:27:20.116Z', cancelled_at: null, source: 'app', author: 'Administrateur', client_name: 'BOLLORE', exit_document_number: 'BS-2026-000004' },
    { id: 203, container_id: 1024, container_number: 'MSX232323', movement_type: 'OUT', movement_datetime: '2026-10-17T23:42:14.676Z', cancelled_at: '2026-10-19T15:34:12.489Z', source: 'app', author: null, client_name: null, exit_document_number: null },
  ],
  derniers_bookings: [{ id: 219, booking_number: 'ZUI232323', client_name: 'BOLLORE', shipping_company: 'ONE', created_at: '2026-10-17T23:37:18.285Z', author: 'Administrateur' }],
};

let location;
function LocationProbe() {
  location = useLocation();
  return null;
}

function renderDashboard({ role = 'admin', url = '/dashboard' } = {}) {
  h.useAuth.mockReturnValue({ user: { id: 1, role, full_name: 'Test' }, can: (permission) => ROLES[role].includes(permission) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="*" element={<Dashboard />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-24T10:00:00.000Z'));
  h.getDashboardOverview.mockResolvedValue(OVERVIEW);
  h.getDashboardAlerts.mockResolvedValue(ALERTS);
  h.getDashboardActivity.mockResolvedValue(ACTIVITY);
  h.getBookings.mockResolvedValue({ bookings: [{ id: 219, booking_number: 'ZUI232323', shipping_company: 'ONE', client_name: 'BOLLORE' }] });
  h.getContainers.mockResolvedValue({ containers: [{ id: 1024, container_number: 'MSX232323', type: '20FT', client_name: 'BOLLORE' }] });
  h.getClients.mockResolvedValue({ clients: [] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe('Dashboard — situation and KPIs', () => {
  it('summarises what needs action first, and the period compared', async () => {
    renderDashboard();
    expect(screen.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeInTheDocument();
    expect(screen.getByText('Vue direction')).toBeInTheDocument();
    expect(await screen.findByText('À traiter en priorité : 47 bookings en retard et 4 échéances dans les 7 jours.')).toBeInTheDocument();
    expect(screen.getByText('Du 25 septembre 2026 au 24 octobre 2026')).toBeInTheDocument();
    expect(screen.getByText('comparé aux 30 jours précédents')).toBeInTheDocument();
    expect(await screen.findByText('Données calculées à 11:02')).toBeInTheDocument();
  });

  it('shows the six KPIs from the server, linking to the filtered lists', async () => {
    renderDashboard();
    const kpis = screen.getByRole('region', { name: 'Indicateurs clés' });
    const late = await within(kpis).findByRole('link', { name: /Bookings en retard/ });
    expect(late).toHaveAttribute('href', '/bookings?status=retard');
    expect(late).toHaveTextContent('47');
    expect(late).toHaveTextContent('120 conteneurs encore à enlever');
    // Le détail additionne bien le total (107 = 20 + 40 + 47) : aucun statut actif n'est oublié.
    expect(within(kpis).getByRole('link', { name: /Bookings actifs/ })).toHaveTextContent('20 en cours · 40 en attente · 47 en retard');
    expect(within(kpis).getByRole('link', { name: /Conteneurs sur le parc/ })).toHaveAttribute('href', '/containers?movement=IN');
    // Flux : valeur de la période et comparaison, sans lien (aucune liste filtrée par date n'existe).
    expect(within(kpis).getByText('Entrées').closest('div')).toHaveTextContent('192');
    expect(within(kpis).getByText('+380 %')).toBeInTheDocument();
    expect(within(kpis).getByText('-20 %')).toBeInTheDocument();
    expect(within(kpis).getByRole('link', { name: /Clients actifs/ })).toHaveTextContent('sur 52 clients enregistrés');
  });

  it('never invents a percentage when the previous period is empty', async () => {
    renderDashboard();
    const panel = (await screen.findByRole('heading', { name: 'Bookings par statut' })).closest('section');
    // Clôturés : 2 contre 0 → « +2 », jamais « +∞ % ».
    expect(await within(panel).findByText('+2')).toBeInTheDocument();
    expect(within(panel).queryByText(/Infinity|∞/)).toBeNull();
  });
});

describe('Dashboard — alerts', () => {
  it('lists the active alerts most urgent first, explains each rule and opens each record', async () => {
    renderDashboard();
    const list = await screen.findByRole('list', { name: 'Alertes' });
    const groups = within(list).getAllByRole('listitem').filter((item) => item.parentElement === list);
    // Les alertes à zéro (sorties à finaliser, surcharges) n'apparaissent pas.
    expect(groups.map((group) => group.querySelector('p > span.font-semibold').textContent)).toEqual([
      'Bookings en retard',
      'Échéances dans les 7 jours',
      'Bookings sans date de fin',
      'Conteneurs sans client',
    ]);
    expect(within(groups[0]).getByText('Critique')).toBeInTheDocument();
    expect(within(groups[0]).getByText('Date de fin dépassée alors que des conteneurs restent à enlever.')).toBeInTheDocument();
    expect(within(groups[0]).getByRole('link', { name: 'BK-9' })).toHaveAttribute('href', '/bookings/9');
    expect(within(groups[0]).getByText('10 jours de retard · 4 conteneurs à enlever · ALPHA')).toBeInTheDocument();
    expect(within(groups[0]).getByRole('link', { name: /Voir les 47 dans la liste/ })).toHaveAttribute('href', '/bookings?status=retard');
    expect(within(groups[1]).getByText('Échéance aujourd’hui · 9 conteneurs à enlever · CIMENCAM 39')).toBeInTheDocument();
  });

  it('shows three lines, then the others on demand', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const list = await screen.findByRole('list', { name: 'Alertes' });
    expect(within(list).queryByRole('link', { name: 'BK-12' })).toBeNull();
    const more = within(list).getByRole('button', { name: 'Afficher 1 de plus' });
    await user.click(more);
    expect(within(list).getByRole('link', { name: 'BK-12' })).toBeInTheDocument();
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('offers to complete the missing data only to accounts that may edit it', async () => {
    renderDashboard({ role: 'admin' });
    const fixes = await screen.findAllByRole('link', { name: 'Compléter' });
    expect(fixes.map((link) => link.getAttribute('href'))).toEqual(['/bookings/121/edit', '/containers/1003/edit']);
  });

  it('an operator (own containers only) and a viewer get no shortcut to a form they may be refused', async () => {
    renderDashboard({ role: 'operator' });
    await screen.findByRole('list', { name: 'Alertes' });
    expect(screen.queryByRole('link', { name: 'Compléter' })).toBeNull();
  });

  it('says so when there is nothing to report', async () => {
    h.getDashboardAlerts.mockResolvedValue({ ...ALERTS, total: 0, alerts: ALERTS.alerts.map((alert) => ({ ...alert, count: 0, items: [] })) });
    renderDashboard();
    expect(await screen.findByText(/Rien à signaler/)).toBeInTheDocument();
    expect(screen.getByText(/l’exploitation est à jour/)).toBeInTheDocument();
  });

  it('an alert failure does not hide the rest of the dashboard', async () => {
    h.getDashboardAlerts.mockRejectedValue(Object.assign(new Error('Erreur interne du serveur.'), { status: 500 }));
    renderDashboard();
    // Erreur serveur : deux nouvelles tentatives (1 s puis 2 s) avant d'afficher l'échec.
    expect(await screen.findByText('Erreur interne du serveur.', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Indicateurs clés' })).getByRole('link', { name: /Bookings en retard/ })).toHaveTextContent('47');
  }, 10000);
});

describe('Dashboard — period, refresh, resilience', () => {
  it('remembers the chosen period for the way back (breadcrumbs, menu, G then D)', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(screen.getByRole('button', { name: '90 jours' }));

    await waitFor(() => expect(window.sessionStorage.getItem('sobro:dashboard-search')).toBe('periode=90'));
    window.sessionStorage.clear();
  });

  it('requests the last 30 days by default, then the chosen preset, kept in the URL', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenCalledWith({ date_from: '2026-09-25', date_to: '2026-10-24' }, { fresh: false }));

    await user.click(screen.getByRole('button', { name: '90 jours' }));
    expect(location.search).toBe('?periode=90');
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenLastCalledWith({ date_from: '2026-07-27', date_to: '2026-10-24' }, { fresh: false }));
    expect(screen.getByRole('button', { name: '90 jours' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a single segment marks the active period, repeated on each zone it governs', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const control = () => screen.getByRole('group', { name: 'Période analysée' });
    const pressed = () => within(control()).getAllByRole('button').filter((button) => button.getAttribute('aria-pressed') === 'true');
    expect(pressed().map((button) => button.textContent)).toEqual(['30 jours']);
    const operations = screen.getByRole('region', { name: 'Opérations et parc' });
    expect(within(operations).getByText('30 derniers jours')).toBeInTheDocument();

    await user.click(within(control()).getByRole('button', { name: '12 mois' }));
    expect(pressed().map((button) => button.textContent)).toEqual(['12 mois']);
    expect(within(operations).getByText('12 derniers mois')).toBeInTheDocument();
  });

  it('prepares a period as soon as it is pointed at or focused, so the switch is instant', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Données calculées à 11:02');

    await user.hover(screen.getByRole('button', { name: '90 jours' }));
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenCalledWith({ date_from: '2026-07-27', date_to: '2026-10-24' }, { fresh: false }));
    // Préparée, pas choisie : la période affichée ne change pas.
    expect(location.search).toBe('');
    expect(screen.getByRole('button', { name: '30 jours' })).toHaveAttribute('aria-pressed', 'true');

    screen.getByRole('button', { name: '7 jours' }).focus();
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenCalledWith({ date_from: '2026-10-18', date_to: '2026-10-24' }, { fresh: false }));
  });

  it('a hand-edited URL never reaches the server as an invalid period', async () => {
    renderDashboard({ url: '/dashboard?periode=perso&du=2026-10-10&au=2026-10-01' });
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenCalledWith({ date_from: '2026-09-25', date_to: '2026-10-24' }, { fresh: false }));
  });

  it('checks custom dates before sending them', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.click(screen.getByRole('button', { name: 'Dates' }));
    const from = screen.getByLabelText('Du');
    const to = screen.getByLabelText('Au');
    await user.clear(from);
    await user.type(from, '2026-10-10');
    await user.clear(to);
    await user.type(to, '2026-10-01');
    await user.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(screen.getByRole('alert')).toHaveTextContent('La date de début doit précéder la date de fin.');
    expect(location.search).toBe('');

    await user.clear(to);
    await user.type(to, '2026-10-15');
    await user.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(location.search).toBe('?periode=perso&du=2026-10-10&au=2026-10-15');
  });

  it('Refresh asks the server for a fresh computation of the three blocks', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Données calculées à 11:02');
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(h.getDashboardOverview).toHaveBeenLastCalledWith(expect.any(Object), { fresh: true }));
    expect(h.getDashboardAlerts).toHaveBeenLastCalledWith({ fresh: true });
    expect(h.getDashboardActivity).toHaveBeenLastCalledWith({ fresh: true });
    expect(await screen.findByText(/Données actualisées à/)).toBeInTheDocument();
  });

  it('a block reported unavailable by the server is marked as such; the others stay', async () => {
    h.getDashboardOverview.mockResolvedValue({ ...OVERVIEW, containers: null, unavailable: ['containers'] });
    renderDashboard();
    const yard = (await screen.findByRole('heading', { name: 'Parc à conteneurs' })).closest('section');
    expect(await within(yard).findByRole('alert')).toHaveTextContent('momentanément indisponibles');
    expect(within(yard).getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    const kpis = screen.getByRole('region', { name: 'Indicateurs clés' });
    expect(within(kpis).getByText('Conteneurs sur le parc').closest('div')).toHaveTextContent('Indisponible pour le moment');
    expect(within(kpis).getByRole('link', { name: /Bookings en retard/ })).toHaveTextContent('47');
  });
});

describe('Dashboard — sections', () => {
  it('groups the panels by business area: priorities, then operations', async () => {
    renderDashboard();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Priorités', 'Opérations et parc']);
    const operations = screen.getByRole('region', { name: 'Opérations et parc' });
    const panels = within(operations).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(panels).toEqual(expect.arrayContaining(['Entrées et sorties du parc', 'Parc à conteneurs', 'Clients les plus actifs', 'Activité récente']));
    const priorities = screen.getByRole('region', { name: 'Priorités' });
    expect(within(priorities).getByRole('heading', { level: 3, name: 'Accès rapides' })).toBeInTheDocument();
  });

  it('folds a zone with its title (a disclosure button), keeps its period visible, and remembers it', async () => {
    const user = userEvent.setup();
    const { unmount } = renderDashboard();
    const toggle = within(screen.getByRole('heading', { level: 2, name: 'Opérations et parc' })).getByRole('button', { name: 'Opérations et parc' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const operations = screen.getByRole('region', { name: 'Opérations et parc' });
    expect(within(operations).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    expect(within(operations).getByText('30 derniers jours')).toBeInTheDocument();
    // Les autres zones restent ouvertes.
    expect(within(screen.getByRole('region', { name: 'Priorités' })).getByRole('heading', { level: 3, name: 'Accès rapides' })).toBeInTheDocument();

    unmount();
    renderDashboard();
    const again = screen.getByRole('button', { name: 'Opérations et parc' });
    expect(again).toHaveAttribute('aria-expanded', 'false');
    await user.click(again);
    expect(within(screen.getByRole('region', { name: 'Opérations et parc' })).getByRole('heading', { level: 3, name: 'Parc à conteneurs' })).toBeInTheDocument();
  });

  it('yard: stock by type, oldest containers, and the exit stays flagged as indicative', async () => {
    renderDashboard();
    const yard = (await screen.findByRole('heading', { name: 'Parc à conteneurs' })).closest('section');
    expect(await within(yard).findByText('106,8 j')).toBeInTheDocument();
    const table = within(yard).getByRole('table', { name: 'Conteneurs sur le parc par type et par état' });
    expect(within(table).getByRole('rowheader', { name: '40FT' }).closest('tr')).toHaveTextContent('911710');
    expect(within(table).queryByRole('rowheader', { name: '40HC' })).toBeNull();
    expect(within(table).getByRole('rowheader', { name: 'Total' }).closest('tr')).toHaveTextContent('27449323');
    expect(within(yard).getByText(/^85\s%\sdu parc est plein$/)).toBeInTheDocument();
    expect(within(yard).getByRole('link', { name: 'ZKUM00329' })).toHaveAttribute('href', '/containers/829');
    expect(within(yard).getByText('Moyenne 22,1 j · médiane 5,7 j (12 sorties).')).toBeInTheDocument();
    expect(within(yard).getByText(/Indicatif : 12 séjours sur 12/)).toBeInTheDocument();
  });

  it('chart: keyboard browsing shows the detail of a day; the data is also available as a table', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const chart = await screen.findByRole('group', { name: /Graphique des entrées et sorties/ });
    chart.focus();
    await user.keyboard('{Home}');
    const tooltip = within(chart).getByRole('status');
    expect(tooltip).toHaveTextContent('25 sept. 2026');
    expect(tooltip).toHaveTextContent('Entrées1');
    await user.keyboard('{End}');
    expect(within(chart).getByRole('status')).toHaveTextContent('Sorties0');

    await user.click(screen.getByRole('button', { name: 'Voir les données' }));
    const table = screen.getByRole('table', { name: 'Entrées et sorties par période' });
    expect(within(table).getAllByRole('row')).toHaveLength(31);
    expect(screen.getByText('3 mouvements annulés sur la période (non comptés).')).toBeInTheDocument();
  });

  it('clients: the most active, with their late bookings', async () => {
    renderDashboard();
    const panel = (await screen.findByRole('heading', { name: 'Clients les plus actifs' })).closest('section');
    expect((await within(panel).findAllByRole('link', { name: 'CIMENCAM 39' }))[0]).toHaveAttribute('href', '/clients/90');
    expect(within(panel).getAllByText('1 en retard')[0]).toBeInTheDocument();
  });

  it('activity: recorded movements with author, exit slip and cancellations', async () => {
    renderDashboard();
    const panel = (await screen.findByRole('heading', { name: 'Activité récente' })).closest('section');
    expect(await within(panel).findByText('BS-2026-000004')).toBeInTheDocument();
    expect(within(panel).getByText('Annulé')).toBeInTheDocument();
    expect(within(panel).getByText(/Auteur non renseigné/)).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'ZUI232323' })).toHaveAttribute('href', '/bookings/219');
  });
});

describe('Dashboard — roles', () => {
  it('admin: creation shortcuts; operator: activity right after the priorities', async () => {
    const { unmount } = renderDashboard({ role: 'admin' });
    const actions = (await screen.findByRole('heading', { name: 'Accès rapides' })).closest('section');
    expect(within(actions).getByRole('link', { name: 'Nouveau booking' })).toHaveAttribute('href', '/bookings/new');
    expect(within(actions).getByRole('link', { name: 'Ajouter un client' })).toBeInTheDocument();
    unmount();

    renderDashboard({ role: 'operator' });
    expect(screen.getByText('Vue exploitation')).toBeInTheDocument();
    const operatorActions = (await screen.findByRole('heading', { name: 'Accès rapides' })).closest('section');
    expect(within(operatorActions).queryByRole('link', { name: 'Nouveau booking' })).toBeNull();
    expect(within(operatorActions).getByRole('link', { name: 'Enregistrer un conteneur' })).toBeInTheDocument();
    const titles = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(titles.indexOf('Activité récente')).toBeLessThan(titles.indexOf('Entrées et sorties du parc'));
  });

  it('viewer: consultation shortcuts only', async () => {
    renderDashboard({ role: 'viewer' });
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    const actions = (await screen.findByRole('heading', { name: 'Accès rapides' })).closest('section');
    expect(within(actions).getAllByRole('link').map((link) => link.textContent)).toEqual(['Bookings en retard', 'Conteneurs sur le parc', 'Conteneurs sortis']);
  });
});

describe('Dashboard — quick search', () => {
  it('searches bookings, containers and clients on the server and opens the chosen record', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const input = screen.getByRole('combobox', { name: 'Recherche rapide' });
    await user.type(input, 'MSX');
    const listbox = await screen.findByRole('listbox');
    await within(listbox).findByRole('option', { name: /MSX232323/ });
    expect(h.getContainers).toHaveBeenCalledWith({ search: 'MSX', limit: 5 });
    expect(within(listbox).getByText('Bookings')).toBeInTheDocument();
    expect(within(listbox).getByText('Conteneurs')).toBeInTheDocument();
    expect(within(listbox).queryByText('Clients')).toBeNull();

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(input.getAttribute('aria-activedescendant')).toBe(within(listbox).getByRole('option', { name: /MSX232323/ }).id);
    await user.keyboard('{Enter}');
    expect(location.pathname).toBe('/containers/1024');
    expect(location.state).toMatchObject({ from: '/dashboard' });
  });

  it('waits for two characters before searching', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await user.type(screen.getByRole('combobox', { name: 'Recherche rapide' }), 'M');
    expect(screen.getByText('Saisissez au moins 2 caractères.')).toBeInTheDocument();
    expect(h.getBookings).not.toHaveBeenCalled();
  });
});

describe('Dashboard — English', () => {
  it('is fully translated', async () => {
    await act(() => i18n.changeLanguage('en'));
    renderDashboard();
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(await screen.findByText('Needs attention first: 47 late bookings and 4 deadlines within 7 days.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '12 months' })).toBeInTheDocument();
    expect(await screen.findByText('10 days late · 4 containers to remove · ALPHA')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Container yard' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Operations and yard' })).toHaveTextContent('Last 30 days');
  });
});

describe('Dashboard — facturation (vue d’ensemble fondue dans le tableau de bord)', () => {
  const BILLING_ROLE = [...ROLES.admin, 'billing:read'];
  const FACTURATION = {
    reste_a_encaisser: 1800000,
    a_rembourser: 0,
    dossiers_factures: 4,
    specimens: 0,
    facture: { current: 3000000, previous: 1000000 },
    recu: { current: 1200000, previous: 900000 },
    series: { ...series(30), facture: Array(30).fill(0), recu: Array(30).fill(0) },
    debiteurs: { items: [{ client_id: 7, name: 'KREW', code: 'CLI0007', balance: 1800000, files: 2 }], count: 1 },
  };
  const BILLING_ALERTS = [
    { key: 'factures_impayees', severity: 'high', days: 30, count: 3, items: [{ id: 4, file_id: 4, number: 'DEB2600004', client_name: 'KREW', balance: 800000, oldest_invoice_on: '2026-09-01', days_overdue: 53 }] },
    { key: 'pieces_manquantes', severity: 'high', days: 7, count: 1, items: [{ id: 5, file_id: 5, number: 'DEB2600005', client_name: 'SOCAMAR', missing_count: 2, since: '2026-10-10', days_waiting: 14 }] },
    {
      key: 'cautions_a_recuperer',
      severity: 'medium',
      days: 60,
      count: 1,
      items: [{ id: 11, file_id: 6, number: 'DEB2600006', client_name: 'KREW', label: 'Caution conteneur', amount: 500000, third_party_name: 'MSC', days_held: 84 }],
    },
  ];

  function renderWithBilling(role = 'admin') {
    ROLES.billing = BILLING_ROLE;
    h.getDashboardOverview.mockResolvedValue({ ...OVERVIEW, facturation: FACTURATION });
    h.getDashboardAlerts.mockResolvedValue({ ...ALERTS, total: ALERTS.total + 5, alerts: [...ALERTS.alerts, ...BILLING_ALERTS] });
    return renderDashboard({ role });
  }

  it('shows the billing panel right after the priorities, for whoever reads billing', async () => {
    renderWithBilling('billing');
    const zone = await screen.findByRole('region', { name: 'Facturation et finances' });
    const panel = within(zone).getByRole('heading', { level: 3, name: 'Facturation' }).closest('section');
    expect(await within(panel).findByRole('link', { name: /^Reste à encaisser \(FCFA\) : 1.800.000/ })).toBeInTheDocument();
    const zones = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(zones).toEqual(['Priorités', 'Facturation et finances', 'Opérations et parc']);
  });

  it('adds the billing alerts to the priorities, with the thresholds of the Settings, each opening its file', async () => {
    renderWithBilling('billing');
    const list = await screen.findByRole('list', { name: 'Alertes' });
    const group = (title) => within(list).getByText(title).closest('li');

    const unpaid = group('Factures impayées');
    expect(within(unpaid).getByText('Dossiers facturés dont le solde reste dû plus de 30 jours après la première facture.')).toBeInTheDocument();
    expect(within(unpaid).getByRole('link', { name: 'DEB2600004' })).toHaveAttribute('href', '/facturation/dossiers/4');
    expect(within(unpaid).getByText((_, node) => node?.tagName === 'P' && node.textContent.replace(/\s/g, ' ') === 'Facturé il y a 53 jours · Reste 800 000 FCFA · KREW')).toBeInTheDocument();

    const missing = group('Pièces justificatives manquantes');
    expect(within(missing).getByText(/plus de 7 jours/)).toBeInTheDocument();
    expect(within(missing).getByText('2 pièces manquantes · En attente depuis 14 jours · SOCAMAR')).toBeInTheDocument();

    const cautions = group('Cautions à récupérer');
    expect(within(cautions).getByRole('link', { name: 'DEB2600006' })).toHaveAttribute('href', '/facturation/dossiers/6');
    expect(within(cautions).getByText(/^Caution conteneur · 500.000.FCFA · MSC · Payée il y a 84 jours · KREW$/)).toBeInTheDocument();
  });

  it('names the unpaid files in the situation sentence', async () => {
    renderWithBilling('billing');
    expect(await screen.findByText('À traiter en priorité : 47 bookings en retard, 4 échéances dans les 7 jours et 3 dossiers impayés.')).toBeInTheDocument();
  });

  it('shows nothing about billing to an account that cannot read it', async () => {
    renderDashboard();
    await screen.findByRole('list', { name: 'Alertes' });
    expect(screen.queryByRole('heading', { name: 'Facturation' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Facturation et finances' })).toBeNull();
  });
});
