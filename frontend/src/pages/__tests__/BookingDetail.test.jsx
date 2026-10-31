import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BookingDetail from '../BookingDetail';
import LocationProbe from '../../test/LocationProbe';

// Seuls les hooks de données sont simulés : la page et ses composants
// (StatCard, Table, StatusBadge...) sont rendus pour de vrai.
const { useBookingStats, useDeleteBooking, deleteMutate, showToast, useContainers, useCancelContainerProcessing, cancelMutate, useAuth } = vi.hoisted(() => ({
  useDeleteBooking: vi.fn(),
  deleteMutate: vi.fn(),
  showToast: vi.fn(),
  useCancelContainerProcessing: vi.fn(),
  cancelMutate: vi.fn(),
  useAuth: vi.fn(),
  useBookingStats: vi.fn(),
  useContainers: vi.fn(),
}));

vi.mock('../../hooks/useBookings', () => ({ useBookingStats, useDeleteBooking }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useContainers', () => ({ useContainers, useCancelContainerProcessing }));
vi.mock('../../context/AuthContext', () => ({ useAuth }));
// La section des dossiers a ses propres tests : ici, ce que la fiche lui confie.
vi.mock('../../components/billing/RelatedFiles', () => ({
  default: ({ filter, newLink, showBooking, emptyText }) => (
    <section aria-label="dossiers du booking">
      {JSON.stringify(filter)} · {newLink ?? 'sans création'} · booking {String(showBooking)} · {emptyText}
    </section>
  ),
}));
// La fenêtre de sortie a ses propres tests : ici, on vérifie qu'elle s'ouvre pour le bon conteneur.
vi.mock('../../components/exits/ExitContainerDialog', () => ({
  default: ({ open, container, bookingId, canShare, canAssign }) =>
    open ? (
      <div role="dialog" aria-label="stub-sortie">
        sortie de {container.container_number} · booking {String(bookingId)} · partage {String(canShare)} · affectation {String(canAssign)}
      </div>
    ) : null,
}));

// Superviseur : crée des conteneurs, les traite et annule un traitement.
const SUPERVISOR = ['containers:create', 'containers:process', 'containers:unprocess'];
function asUser(permissions = SUPERVISOR) {
  useAuth.mockReturnValue({ can: (permission) => permissions.includes(permission) });
}

// Même forme que GET /api/bookings/:id/stats.
function statsFixture(alerts = {}, booking = {}, total = {}) {
  return {
    booking: {
      id: 103,
      booking_number: 'BK9900001',
      shipping_company: 'MAERSK',
      client: { id: 5, name: 'CLIENT ALPHA' },
      start_date: '2026-04-01',
      end_date: '2026-04-15',
      status: 'en_cours',
      planned_quantity: null,
      days_past_end: 0,
      days_late: 0,
      ...booking,
    },
    details: [
      { type: '40FT', qte_bk: 10, qte_enl: 7, solde: 3, pct: 70 },
      { type: '20FT', qte_bk: 11, qte_enl: 5, solde: 6, pct: 45 },
      { type: '10FT', qte_bk: 2, qte_enl: 0, solde: 2, pct: 0 },
    ],
    total: { qte_bk: 23, attached: 23, qte_enl: 12, solde: 11, pct: 52, ...total },
    alerts: { is_late: false, is_almost_done: false, is_empty: false, is_over_planned: false, ...alerts },
  };
}

const CONTAINERS = [
  { id: 501, container_number: 'MSCU0000001', type: '40FT', state: 'PLEIN', is_processed: false },
  { id: 502, container_number: 'MSCU0000002', type: '20FT', state: 'VIDE', is_processed: true },
];

function mockStats(data) {
  useBookingStats.mockReturnValue({ data, isLoading: false, isError: false, error: null });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPage(entry = '/bookings/103') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/bookings/:id" element={<BookingDetail />} />
        <Route path="/bookings/:id/edit" element={<LocationDisplay />} />
        <Route path="/bookings" element={<LocationDisplay />} />
        <Route path="/containers/new" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

// Le tableau "détails" est repéré par ses en-têtes (Rattachés...), pour le
// distinguer du tableau des conteneurs.
function detailsTable() {
  const table = screen
    .getAllByRole('table')
    .find((candidate) => within(candidate).queryByRole('columnheader', { name: 'Rattachés' }));
  expect(table).toBeDefined();
  return table;
}

function cellTexts(row) {
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent.replace(/\s/g, ''));
}

function detailsRow(type) {
  return within(detailsTable()).getByRole('row', { name: new RegExp(type) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStats(statsFixture());
  useContainers.mockReturnValue({
    data: { containers: CONTAINERS, pagination: { page: 1, limit: 100, total: 2, totalPages: 1 } },
    isLoading: false,
    isError: false,
  });
  useCancelContainerProcessing.mockReturnValue({ mutate: cancelMutate, isPending: false, reset: vi.fn() });
  useDeleteBooking.mockReturnValue({ mutate: deleteMutate, isPending: false });
  asUser();
});

describe('BookingDetail — rendu', () => {
  it('charge les stats et les conteneurs du booking de l\'URL', () => {
    renderPage();

    expect(useBookingStats).toHaveBeenCalledWith('103');
    // 10 conteneurs par page (standard des listes).
    expect(useContainers).toHaveBeenCalledWith({ booking_id: '103', page: 1, limit: 10 });
  });

  it('affiche les 3 StatCard QTE_BK, QTE_ENL et SOLDE avec les totaux', () => {
    renderPage();

    expect(screen.getByRole('group', { name: 'QTE_BK' })).toHaveTextContent('23');
    expect(screen.getByRole('group', { name: 'QTE_ENL' })).toHaveTextContent('12');
    expect(screen.getByRole('group', { name: 'SOLDE' })).toHaveTextContent('11');
  });

  it('affiche une table détails avec une ligne par type (3 lignes)', () => {
    renderPage();

    const dataRows = within(detailsTable()).getAllByRole('row').slice(1);
    expect(dataRows).toHaveLength(3);
    expect(dataRows.map((row) => cellTexts(row)[0])).toEqual(['40FT', '20FT', '10FT']);
  });

  it('n\'affiche aucune alerte quand aucune ne s\'applique', () => {
    renderPage();

    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('affiche l\'alerte de retard si is_late, avec le nombre de jours écoulés depuis la date de fin', () => {
    mockStats(statsFixture({ is_late: true }, { status: 'retard', days_past_end: 12, days_late: 12 }));
    renderPage();

    // Une seule mention, avec ce qui reste à faire (pas de badge en double dans l'en-tête).
    expect(screen.getByRole('alert')).toHaveTextContent('En retard de 12 jours : 11 conteneurs restent à enlever');
    expect(screen.queryByText('Retard : 12 jours')).not.toBeInTheDocument();
  });

  it('ne présente jamais un booking clôturé comme en retard, même sa date de fin dépassée', () => {
    mockStats(statsFixture({}, { status: 'cloture', days_past_end: 30, days_late: 0 }));
    renderPage();

    expect(screen.queryByText(/Retard/)).not.toBeInTheDocument();
    expect(screen.queryByText(/dépassée/)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('distingue les conteneurs prévus des rattachés, et signale plus de rattachés que de prévus', () => {
    mockStats(statsFixture({ is_over_planned: true }, { planned_quantity: 20 }, { qte_bk: 20, attached: 23, solde: 11 }));
    renderPage();

    expect(screen.getByRole('group', { name: 'QTE_BK' })).toHaveTextContent('20');
    expect(screen.getByRole('group', { name: 'QTE_BK' })).toHaveTextContent('23 rattachés');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '23 conteneurs rattachés pour 20 prévus : vérifiez le nombre prévu (aucun conteneur n’a été détaché)'
    );
  });

  it('dit quand le nombre prévu n\'est pas renseigné (booking ancien ou importé)', () => {
    renderPage();

    expect(screen.getByRole('group', { name: 'QTE_BK' })).toHaveTextContent('Non renseigné : nombre rattaché');
  });

  it('affiche l\'alerte presque terminé si is_almost_done', () => {
    mockStats(statsFixture({ is_almost_done: true }));
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(/presque terminé/i);
  });

  it('affiche l\'alerte booking vide si is_empty', () => {
    mockStats(statsFixture({ is_empty: true }));
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(/aucun conteneur/i);
  });

  it('affiche plusieurs alertes simultanément', () => {
    mockStats(statsFixture({ is_late: true, is_almost_done: true }));
    renderPage();

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts.map((alert) => alert.textContent).join(' ')).toMatch(/en retard/i);
    expect(alerts.map((alert) => alert.textContent).join(' ')).toMatch(/presque terminé/i);
  });
});

describe('BookingDetail — calculs affichés', () => {
  it('affiche le % de chaque type et le % global', () => {
    renderPage();

    expect(cellTexts(detailsRow('40FT'))).toContain('70%');
    expect(cellTexts(detailsRow('20FT'))).toContain('45%');
    expect(cellTexts(detailsRow('10FT'))).toContain('0%');
    expect(screen.getByText(/52\s?%/)).toBeInTheDocument();
  });

  it('affiche le SOLDE de chaque type dans la colonne SOLDE', () => {
    renderPage();

    // Colonnes : Type, Rattachés, Enlevés, À enlever, %
    expect(cellTexts(detailsRow('40FT'))).toEqual(['40FT', '10', '7', '3', '70%']);
    expect(cellTexts(detailsRow('20FT'))).toEqual(['20FT', '11', '5', '6', '45%']);
    expect(cellTexts(detailsRow('10FT'))).toEqual(['10FT', '2', '0', '2', '0%']);
  });
});

describe('BookingDetail — interactions', () => {
  it('« Sortie » ouvre la fenêtre de sortie de ce conteneur, avec le booking pour la mise à jour des stats', async () => {
    const user = userEvent.setup();
    renderPage();

    const row = screen.getByRole('row', { name: /MSCU0000001/ });
    await user.click(within(row).getByRole('button', { name: 'Enregistrer la sortie MSCU0000001' }));

    // bookingId (clé des stats, telle que dans l'URL) : mise à jour immédiate des stats si la sortie traite le conteneur.
    expect(screen.getByRole('dialog', { name: 'stub-sortie' })).toHaveTextContent('sortie de MSCU0000001 · booking 103 · partage true · affectation false');
  });

  it('montre sur téléphone une carte par conteneur : lien, type, état en clair, traitement et action', async () => {
    const user = userEvent.setup();
    renderPage();

    const cards = within(screen.getByRole('list', { name: 'Conteneurs du booking' })).getAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole('link', { name: 'MSCU0000001' })).toHaveAttribute('href', '/containers/501');
    expect(cards[0]).toHaveTextContent('Plein');
    expect(cards[0]).not.toHaveTextContent('PLEIN');
    expect(cards[0]).toHaveTextContent('En attente');
    expect(cards[1]).toHaveTextContent('Traité');
    expect(within(cards[1]).getByRole('button', { name: 'Annuler le traitement de MSCU0000002' })).toBeInTheDocument();

    await user.click(within(cards[0]).getByRole('button', { name: 'Enregistrer la sortie MSCU0000001' }));
    expect(screen.getByRole('dialog', { name: 'stub-sortie' })).toBeInTheDocument();
  });

  it('ne propose pas la sortie pour un conteneur déjà traité', () => {
    renderPage();

    const row = screen.getByRole('row', { name: /MSCU0000002/ });
    expect(within(row).queryByRole('button', { name: /enregistrer la sortie/i })).not.toBeInTheDocument();
  });

  it('« Ajouter un conteneur » redirige vers le formulaire avec le booking présélectionné', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByText('Ajouter un conteneur'));

    expect(screen.getByTestId('location')).toHaveTextContent('/containers/new?booking_id=103');
  });
});

describe('BookingDetail — cas d\'erreur', () => {
  it('affiche « Booking introuvable » (404) avec un retour à la liste', () => {
    const error = Object.assign(new Error('Réservation introuvable.'), { status: 404 });
    useBookingStats.mockReturnValue({ data: undefined, isLoading: false, isError: true, error });

    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Booking introuvable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute('href', '/bookings');
    expect(screen.queryByRole('group', { name: 'QTE_BK' })).not.toBeInTheDocument();
  });

  it("traite un id mal formé comme introuvable, sans appeler l'API", () => {
    useBookingStats.mockReturnValue({ data: undefined, isLoading: false, isError: false, error: null });

    renderPage('/bookings/abc');

    expect(useBookingStats).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Booking introuvable' })).toBeInTheDocument();
  });

  it('affiche un message générique si l\'erreur n\'en fournit pas', () => {
    useBookingStats.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: null });

    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Impossible de charger ce booking' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger le booking.');
  });
});

describe('BookingDetail — états intermédiaires', () => {
  it('affiche un état de chargement tant que les stats ne sont pas arrivées', () => {
    useBookingStats.mockReturnValue({ data: undefined, isLoading: true, isError: false, error: null });

    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement du booking' })).toHaveAttribute('aria-busy', 'true');
  });

  it('pagine les conteneurs par 10 et annonce leur nombre', async () => {
    const user = userEvent.setup();
    useContainers.mockReturnValue({
      data: { containers: CONTAINERS, pagination: { page: 1, limit: 10, total: 25, totalPages: 3 } },
      isLoading: false,
    });

    renderPage();

    expect(screen.getByText('25 conteneurs')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /suivant/i }));
    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', page: 2, limit: 10 });
  });

  it('gère un booking sans client ni date de fin, et sans conteneur chargé', () => {
    const stats = statsFixture({ is_empty: true });
    mockStats({ ...stats, booking: { ...stats.booking, client: null, end_date: null } });
    useContainers.mockReturnValue({ data: undefined, isLoading: false });

    renderPage();

    expect(screen.getByText('Sans client')).toBeInTheDocument();
    expect(screen.getByText('Sans date de fin')).toBeInTheDocument();
    expect(screen.getByText('Aucun conteneur pour ce booking.')).toBeInTheDocument();
  });
});

describe('BookingDetail — droits', () => {
  it("le lecteur consulte sans aucun bouton d'action", () => {
    asUser([]);
    renderPage();

    expect(screen.queryByRole('button', { name: /marquer traité/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /annuler le traitement/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Ajouter un conteneur')).not.toBeInTheDocument();
    // Les données restent consultables.
    expect(screen.getByRole('row', { name: /MSCU0000001/ })).toBeInTheDocument();
  });

  it("l'opérateur enregistre les sorties, sans pouvoir annuler un traitement", () => {
    asUser(['containers:create', 'containers:process']);
    renderPage();

    expect(within(screen.getByRole('row', { name: /MSCU0000001/ })).getByRole('button', { name: /enregistrer la sortie/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /annuler le traitement/i })).not.toBeInTheDocument();
  });
});

describe('BookingDetail — annuler le traitement', () => {
  async function openCancel(user) {
    const row = screen.getByRole('row', { name: /MSCU0000002/ });
    await user.click(within(row).getByRole('button', { name: 'Annuler le traitement de MSCU0000002' }));
    return screen.getByRole('dialog', { name: 'Annuler le traitement ?' });
  }

  it("propose l'annulation sur un conteneur traité, avec son numéro", async () => {
    const user = userEvent.setup();
    renderPage();

    const dialog = await openCancel(user);

    expect(dialog).toHaveAccessibleDescription(expect.stringContaining('MSCU0000002'));
  });

  it("envoie le motif avec ce qu'il faut pour mettre les stats à jour", async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openCancel(user);

    await user.type(within(dialog).getByLabelText('Motif de l’annulation'), 'Mauvais conteneur scanné');
    await user.click(within(dialog).getByRole('button', { name: 'Annuler le traitement' }));

    expect(cancelMutate).toHaveBeenCalledWith(
      { id: 502, reason: 'Mauvais conteneur scanné', bookingId: '103', type: '20FT' },
      expect.objectContaining({ onSuccess: expect.any(Function) })
    );
  });

  it('ferme la boîte après succès', async () => {
    const user = userEvent.setup();
    cancelMutate.mockImplementation((variables, { onSuccess }) => onSuccess());
    renderPage();
    const dialog = await openCancel(user);

    await user.type(within(dialog).getByLabelText('Motif de l’annulation'), 'Erreur de saisie');
    await user.click(within(dialog).getByRole('button', { name: 'Annuler le traitement' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('garde la boîte ouverte avec la raison du refus', async () => {
    const user = userEvent.setup();
    useCancelContainerProcessing.mockReturnValue({
      mutate: cancelMutate,
      isPending: false,
      reset: vi.fn(),
      error: new Error('Impossible : le booking de ce conteneur a été supprimé.'),
    });
    renderPage();

    const dialog = await openCancel(user);

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Impossible : le booking de ce conteneur a été supprimé.');
  });
});

describe('BookingDetail — en-tête, modification et suppression', () => {
  const ADMIN = ['bookings:update', 'bookings:delete', 'containers:create', 'containers:process', 'containers:unprocess'];

  it("affiche le fil d'Ariane, le numéro, le statut, la compagnie, le client (lien) et la période", () => {
    renderPage();

    expect(screen.getByRole('navigation', { name: "Fil d'Ariane" })).toHaveTextContent('Bookings');
    expect(screen.getByRole('heading', { level: 1, name: 'BK9900001' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CLIENT ALPHA' })).toHaveAttribute('href', '/clients/5');
    expect(screen.getByText('MAERSK')).toBeInTheDocument();
    expect(screen.getByText('01/04/2026')).toBeInTheDocument();
    expect(screen.getByText('15/04/2026')).toBeInTheDocument();
  });

  it("revient à la liste d'origine, filtres compris", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[{ pathname: '/bookings/103', state: { from: '/bookings?status=retard' } }]}>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetail />} />
          <Route path="/bookings" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings?status=retard');
  });

  it('ne propose ni Modifier ni Supprimer sans les droits', () => {
    renderPage();

    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('ouvre la page de modification', async () => {
    const user = userEvent.setup();
    asUser(ADMIN);
    renderPage();

    await user.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings/103/edit');
  });

  it('bloque la suppression tant que des conteneurs restent à traiter, raison écrite', () => {
    asUser(ADMIN);
    renderPage();

    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    expect(screen.getByText('Suppression impossible : 11 conteneurs non traités.')).toBeInTheDocument();
  });

  it('supprime un booking entièrement traité, confirme et revient à la liste', async () => {
    const user = userEvent.setup();
    asUser(ADMIN);
    const stats = statsFixture();
    mockStats({ ...stats, total: { qte_bk: 23, qte_enl: 23, solde: 0, pct: 100 } });
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce booking ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(103, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Booking « BK9900001 » supprimé.');
    expect(screen.getByTestId('location')).toHaveTextContent('/bookings');
  });

  it('garde la boîte ouverte avec la raison du serveur en cas de refus', async () => {
    const user = userEvent.setup();
    asUser(ADMIN);
    const stats = statsFixture();
    mockStats({ ...stats, total: { qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 } });
    deleteMutate.mockImplementation((id, { onError }) => onError(new Error('Impossible de supprimer cette réservation : 1 conteneur(s) non traité(s).')));
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));

    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('1 conteneur(s) non traité(s)');
  });
});

describe('BookingDetail — formulaires ouverts d’ici : « Annuler » y ramène', () => {
  function renderWithForms() {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/bookings/103', state: { from: '/bookings?status=retard' } }]}>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetail />} />
          <Route path="/bookings/:id/edit" element={<LocationProbe />} />
          <Route path="/containers/new" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('Ajouter un conteneur : retour à cette fiche booking', async () => {
    renderWithForms();

    await userEvent.click(screen.getByRole('link', { name: 'Ajouter un conteneur' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/containers/new?booking_id=103');
    expect(screen.getByTestId('return-to')).toHaveTextContent('/bookings/103');
  });

  it('Modifier : retour à cette fiche, liste d’origine conservée', async () => {
    asUser(['bookings:update']);
    renderWithForms();

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(screen.getByTestId('return-to')).toHaveTextContent('/bookings/103');
    expect(screen.getByTestId('from')).toHaveTextContent('/bookings?status=retard');
  });
});

describe('BookingDetail — filtres des conteneurs (type, état, statut)', () => {
  const containersSection = () => screen.getByRole('region', { name: /Conteneurs/ });

  it('offers the three filters, all set to « Tous » by default', () => {
    renderPage();

    const section = containersSection();
    expect(within(section).getByLabelText('Type')).toHaveValue('');
    expect(within(section).getByLabelText('État')).toHaveValue('');
    expect(within(section).getByLabelText('Statut')).toHaveValue('');
  });

  it('filters on the server by type, state and processing status, back to page 1', async () => {
    const user = userEvent.setup();
    useContainers.mockReturnValue({
      data: { containers: CONTAINERS, pagination: { page: 1, limit: 10, total: 25, totalPages: 3 } },
      isLoading: false,
    });
    renderPage();
    await user.click(screen.getByRole('button', { name: /suivant/i }));

    const section = containersSection();
    await user.selectOptions(within(section).getByLabelText('Type'), '20FT');
    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', type: '20FT', page: 1, limit: 10 });

    await user.selectOptions(within(section).getByLabelText('État'), 'VIDE');
    await user.selectOptions(within(section).getByLabelText('Statut'), 'en_attente');
    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', type: '20FT', state: 'VIDE', status: 'en_attente', page: 1, limit: 10 });

    await user.selectOptions(within(section).getByLabelText('Statut'), 'en_cours');
    expect(useContainers).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'en_cours' }));

    await user.selectOptions(within(section).getByLabelText('Statut'), 'traite');
    expect(useContainers).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'traite' }));
  });

  it('explains an empty result caused by the filters, and clears them', async () => {
    const user = userEvent.setup();
    renderPage();
    const section = containersSection();
    await user.selectOptions(within(section).getByLabelText('Type'), '10FT');
    useContainers.mockReturnValue({ data: { containers: [], pagination: { page: 1, limit: 10, total: 0 } }, isLoading: false });
    await user.selectOptions(within(section).getByLabelText('État'), 'PLEIN');

    expect(within(section).getByText('Aucun conteneur ne correspond à ces filtres.')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Effacer les filtres' }));

    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', page: 1, limit: 10 });
    expect(within(section).getByLabelText('Type')).toHaveValue('');
  });

  it('keeps the plain empty message without filters', () => {
    useContainers.mockReturnValue({ data: { containers: [], pagination: { page: 1, limit: 10, total: 0 } }, isLoading: false });
    renderPage();

    expect(screen.getByText('Aucun conteneur pour ce booking.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).not.toBeInTheDocument();
  });
});

describe('BookingDetail — filtres des conteneurs dans l’URL', () => {
  it('keeps the list origin (« Retour à la liste ») after changing a container filter', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[{ pathname: '/bookings/103', state: { from: '/bookings?status=retard' } }]}>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetail />} />
          <Route path="/bookings" element={<LocationDisplay />} />
        </Routes>
      </MemoryRouter>
    );

    await user.selectOptions(within(screen.getByRole('region', { name: /Conteneurs/ })).getByLabelText('Type'), '20FT');
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/bookings?status=retard');
  });

  it('restores the filters and page from the URL (back from a form)', () => {
    renderPage('/bookings/103?type=20FT&status=en_attente&page=2');

    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', type: '20FT', status: 'en_attente', page: 2, limit: 10 });
    expect(within(screen.getByRole('region', { name: /Conteneurs/ })).getByLabelText('Statut')).toHaveValue('en_attente');
  });

  it('ignores invalid filter values from a hand-edited URL', () => {
    renderPage('/bookings/103?type=99FT&state=MOUILLE&status=x&page=-1');

    expect(useContainers).toHaveBeenLastCalledWith({ booking_id: '103', page: 1, limit: 10 });
  });
});

describe('BookingDetail — retour vers la page d’origine', () => {
  const FROM_CLIENT = { from: '/clients/5', fromState: { from: '/clients?type=imp_exp' } };

  function renderFrom(state) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/bookings/103', state }]}>
        <Routes>
          <Route path="/bookings/:id" element={<BookingDetail />} />
          <Route path="/bookings/:id/edit" element={<LocationProbe />} />
          <Route path="/clients/:id" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opened from a client: says so and goes back to that client as it was left; the breadcrumb stays on the list', async () => {
    renderFrom(FROM_CLIENT);

    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Bookings' })).toHaveAttribute('href', '/bookings');
    await userEvent.click(screen.getByRole('link', { name: 'Retour au client' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/5');
    expect(screen.getByTestId('from')).toHaveTextContent('/clients?type=imp_exp');
  });

  it('opened from the notifications: « Retour aux notifications »', () => {
    renderFrom({ from: '/notifications?categorie=bookings' });

    expect(screen.getByRole('link', { name: 'Retour aux notifications' })).toHaveAttribute('href', '/notifications?categorie=bookings');
  });

  it('the client link brings back to this booking, and its own origin is kept', async () => {
    renderFrom({ from: '/bookings?status=retard' });

    await userEvent.click(screen.getByRole('link', { name: 'CLIENT ALPHA' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/clients/5');
    expect(screen.getByTestId('from')).toHaveTextContent('/bookings/103');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/bookings?status=retard' });
  });

  it('the edit form keeps the whole origin for the detail shown after saving', async () => {
    asUser(['bookings:update']);
    renderFrom(FROM_CLIENT);

    await userEvent.click(screen.getByRole('link', { name: 'Modifier' }));

    expect(screen.getByTestId('from')).toHaveTextContent('/clients/5');
    expect(JSON.parse(screen.getByTestId('from-state').textContent)).toEqual({ from: '/clients?type=imp_exp' });
  });
});

describe('BookingDetail — dossiers de facturation', () => {
  it('shows the billing files of this booking (without repeating the booking) to whoever reads billing', () => {
    asUser([...SUPERVISOR, 'billing:read']);
    renderPage();

    expect(screen.getByRole('region', { name: 'dossiers du booking' })).toHaveTextContent(
      '{"booking_id":"103"} · sans création · booking false · Aucun dossier de facturation pour ce booking.'
    );
  });

  it('shows nothing about billing to an account that cannot read it', () => {
    asUser(SUPERVISOR);
    renderPage();
    expect(screen.queryByRole('region', { name: 'dossiers du booking' })).not.toBeInTheDocument();
  });
});
