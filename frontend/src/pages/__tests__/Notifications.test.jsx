import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Notifications from '../Notifications';

const h = vi.hoisted(() => ({
  useNotifications: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock('../../hooks/useNotifications', () => ({ useNotifications: h.useNotifications }));

const ITEMS = [
  {
    id: 'permis_expire:12:2026-10-03',
    type: 'permis_expire',
    category: 'permis',
    severity: 'critical',
    title: 'Permis expiré : Jean Mbarga',
    message: 'Le permis P-12 a expiré le 03/10/2026, il y a 12 jours.',
    link: { to: '/drivers/12', label: 'Voir le chauffeur' },
    date: '2026-10-03',
    count: 1,
    read: false,
  },
  {
    id: 'booking_retard:groupe:abcd1234',
    type: 'booking_retard',
    category: 'bookings',
    severity: 'warning',
    title: '44 bookings en retard',
    message: 'Des conteneurs restent à traiter après la date de fin.',
    link: { to: '/bookings?status=retard', label: 'Voir les bookings en retard' },
    date: '2025-06-18',
    count: 44,
    read: true,
    read_at: '2026-10-15T08:30:00.000Z',
  },
  {
    id: 'compte:75:mot_de_passe',
    type: 'compte',
    category: 'compte',
    severity: 'warning',
    title: 'Votre mot de passe a été réinitialisé',
    message: 'Par Administrateur le 13/10/2026 à 11:09.',
    link: { to: '/profil?section=mot-de-passe', label: 'Changer mon mot de passe' },
    date: '2026-10-13T10:09:09.009Z',
    count: 1,
    read: false,
  },
  {
    id: 'compte:74:import',
    type: 'compte',
    category: 'compte',
    severity: 'info',
    title: 'Import délégué',
    message: 'Vous pouvez désormais importer des fichiers (Excel de suivi, PDF de booking), depuis le 13/10/2026 à 11:08.',
    link: { to: '/profil?section=acces', label: 'Voir mes accès' },
    date: '2026-10-13T10:08:40.881Z',
    count: 1,
    read: false,
  },
];

/** `count` notifications de compte (identifiants et titres numérotés), lues ou non. */
const many = (count, read = false) =>
  Array.from({ length: count }, (_, index) => ({
    ...ITEMS[3],
    id: `compte:${index + 1}:role`,
    title: `Notification ${index + 1}`,
    read,
    read_at: read ? '2026-10-15T08:30:00.000Z' : null,
  }));

function mockHook(overrides = {}) {
  const notifications = overrides.notifications ?? ITEMS;
  h.useNotifications.mockReturnValue({
    notifications,
    unreadCount: notifications.filter((n) => !n.read).length,
    incomplete: false,
    generatedAt: '2026-10-15T13:32:00.000Z',
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: h.refetch,
    markRead: h.markRead,
    markAllRead: h.markAllRead,
    ...overrides,
  });
}

function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <output data-testid="location">{`${location.pathname}${location.search}`}</output>
      <output data-testid="from">{location.state?.from ?? ''}</output>
    </>
  );
}

function renderPage(url = '/notifications') {
  // Arbre recréé à chaque rendu : `rerenderPage` relit vraiment le hook (nouvelles données).
  const tree = () => (
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/notifications"
          element={
            <>
              <Notifications />
              <LocationProbe />
            </>
          }
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
  const result = render(tree());
  return { ...result, rerenderPage: () => result.rerender(tree()) };
}

const section = (name) => within(screen.getByRole('region', { name })).getAllByRole('article');
const titles = (articles) => articles.map((article) => within(article).getByRole('heading').textContent);
/** Toutes les cartes, dans l'ordre de la page. */
const items = () => screen.getAllByRole('article');
const dot = (article) => within(article).queryByTestId('pastille-non-lue');

/** Écran simulé : `width` px (les requêtes média de la page sont des min-width). */
function screenWidth(width) {
  window.matchMedia = vi.fn((query) => ({
    matches: width >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockHook();
});

afterEach(() => {
  delete window.matchMedia;
});

describe('Notifications — en-tête', () => {
  it('is a section of the profile: the breadcrumb leads to the dashboard and back to « Mon profil »', () => {
    renderPage();

    const trail = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(trail).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Tableau de bord', '/dashboard'],
      ['Mon profil', '/profil'],
    ]);
    expect(within(trail).getByText('Notifications')).toHaveAttribute('aria-current', 'page');
  });

  it('sits in the profile frame, like « Mes téléchargements » (sections menu, current one marked)', () => {
    renderPage();

    const menu = screen.getByRole('navigation', { name: 'Rubriques du profil' });
    expect(within(menu).getByRole('link', { name: 'Notifications' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).getByRole('link', { name: 'Mes téléchargements' })).toHaveAttribute('href', '/profil/telechargements');
  });

  it('shows the unread count and the time of the last check (Douala)', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByText('3 non lues sur 4')).toBeInTheDocument();
    expect(screen.getByText('Vérifiées à 14:32')).toBeInTheDocument();
  });

  it('marks everything as read, and refreshes on demand', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Tout marquer comme lu' }));
    expect(h.markAllRead).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Actualiser les notifications' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('cannot mark everything as read when nothing is unread', () => {
    mockHook({ notifications: ITEMS.map((n) => ({ ...n, read: true })) });
    renderPage();

    expect(screen.getByRole('button', { name: 'Tout marquer comme lu' })).toBeDisabled();
    expect(screen.getByText('Tout est lu')).toBeInTheDocument();
  });

  it('keeps « Tout marquer comme lu » as the page’s main button, styled like the other pages', () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Tout marquer comme lu' })).toHaveClass('bg-slate-900', 'text-white');
  });

  it('uses light buttons for the filters and the cards, never a dark fill', () => {
    renderPage();

    const buttons = [
      screen.getByRole('button', { name: /^Toutes/ }),
      ...items().flatMap((article) => within(article).queryAllByRole('link')),
    ];
    buttons.forEach((button) => {
      expect(button.className).not.toMatch(/\bbg-slate-(800|900)\b/);
      expect(button.className).not.toMatch(/\btext-white\b/);
    });
  });
});

describe('Notifications — Nouveau, puis Plus tôt', () => {
  it('lists the unread notifications under « Nouveau », the others under « Plus tôt »', () => {
    renderPage();

    expect(titles(section('Nouveau'))).toEqual([
      'Non lue : Permis expiré : Jean Mbarga',
      'Non lue : Votre mot de passe a été réinitialisé',
      'Non lue : Import délégué',
    ]);
    expect(titles(section('Plus tôt'))).toEqual(['44 bookings en retard']);
    const [nouveau, plusTot] = screen.getAllByRole('heading', { level: 2 });
    expect([nouveau.textContent, plusTot.textContent]).toEqual(['Nouveau', 'Plus tôt']);
  });

  it('shows no empty heading', () => {
    mockHook({ notifications: ITEMS.map((n) => ({ ...n, read: true })) });
    renderPage();

    expect(screen.queryByRole('region', { name: 'Nouveau' })).not.toBeInTheDocument();
    expect(section('Plus tôt')).toHaveLength(4);
  });

  it('keeps a notification read during the visit under « Nouveau », without its dot', () => {
    const { rerenderPage } = renderPage();
    mockHook({ notifications: ITEMS.map((n) => ({ ...n, read: true, read_at: '2026-10-15T08:30:00.000Z' })) });

    rerenderPage();

    expect(section('Nouveau')).toHaveLength(3);
    expect(section('Nouveau').every((article) => dot(article) === null)).toBe(true);
  });

  it('adds a notification arriving during the visit to « Nouveau »', () => {
    const { rerenderPage } = renderPage();
    mockHook({ notifications: [...ITEMS, { ...many(1)[0], title: 'Votre rôle a changé' }] });

    rerenderPage();

    expect(titles(section('Nouveau'))).toContain('Non lue : Votre rôle a changé');
  });
});

describe('Notifications — pastille « non lue » à droite', () => {
  it('marks each unread notification with a blue dot on its right end, gone once read', () => {
    renderPage();

    const [permit, password, , bookings] = items();
    expect(dot(permit)).toHaveClass('bg-sky-500');
    // Dernier élément de la carte : à son extrémité droite.
    expect(dot(permit).closest('article > *')).toBe(permit.querySelector(':scope > :last-child'));
    expect(dot(password)).not.toBeNull();
    expect(dot(bookings)).toBeNull();
  });

  it('has no unread marker on the left anymore', () => {
    renderPage();

    const [permit] = items();
    expect(within(permit).getByRole('heading').querySelector('.rounded-full')).toBeNull();
    expect(permit.querySelector(':scope > span.absolute')).toBeNull();
  });

  it('still says « Non lue » to screen readers', () => {
    renderPage();

    expect(within(items()[0]).getByRole('heading')).toHaveTextContent('Non lue : Permis expiré : Jean Mbarga');
  });
});

describe('Notifications — une notification lue le reste', () => {
  it('offers no way to mark a notification as unread again', () => {
    renderPage();

    expect(screen.queryByRole('button', { name: /non lue/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tooltip', { hidden: true })).not.toBeInTheDocument();
  });

  it('lets an unread notification be marked as read without opening it, then focuses its link', async () => {
    const user = userEvent.setup();
    renderPage();

    const [permit, , , bookings] = items();
    await user.click(within(permit).getByRole('button', { name: 'Marquer « Permis expiré : Jean Mbarga » comme lue' }));

    expect(h.markRead).toHaveBeenCalledWith('permis_expire:12:2026-10-03');
    expect(within(permit).getByRole('link', { name: 'Voir le chauffeur' })).toHaveFocus();
    expect(within(bookings).queryByRole('button', { name: /Marquer/ })).not.toBeInTheDocument();
  });

  it('opens the target and marks the notification as read', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(items()[0]).getByRole('link', { name: 'Voir le chauffeur' }));

    expect(h.markRead).toHaveBeenCalledWith('permis_expire:12:2026-10-03');
    expect(screen.getByTestId('location')).toHaveTextContent('/drivers/12');
  });

  it('the opened page knows it comes from the notifications, filters included (« Retour aux notifications »)', async () => {
    const user = userEvent.setup();
    renderPage('/notifications?filtre=non-lues');

    await user.click(within(items()[0]).getByRole('link', { name: 'Voir le chauffeur' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/drivers/12');
    expect(screen.getByTestId('from')).toHaveTextContent('/notifications?filtre=non-lues');
  });

  it('opens a read one without sending a useless « mark as read »', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(items()[3]).getByRole('link', { name: 'Voir les bookings en retard' }));

    expect(h.markRead).not.toHaveBeenCalled();
    expect(screen.getByTestId('location')).toHaveTextContent('/bookings?status=retard');
  });

  it('says when a read notification was read, at Douala time', () => {
    renderPage();

    expect(items()[3]).toHaveTextContent('Lue le 15/10/2026 09:30');
    expect(items()[0]).not.toHaveTextContent('Lue le');
  });
});

describe('Notifications — contenu des cartes', () => {
  it('labels the severity in words, never by color alone, with the useful date', () => {
    renderPage();

    const [permit, , , bookings] = items();
    expect(permit).toHaveTextContent('Critique');
    expect(permit).toHaveTextContent('Permis · Échu le 03/10/2026');
    expect(bookings).toHaveTextContent('À surveiller');
    expect(bookings).toHaveTextContent('Bookings · En retard depuis le 18/06/2025');
  });

  it('never writes « le plus ancien »', () => {
    mockHook({
      notifications: [
        ...ITEMS,
        { ...ITEMS[0], id: 'permis_expire:groupe:1', title: '5 permis expirés', count: 5 },
        { ...ITEMS[0], id: 'permis_expire_bientot:groupe:2', type: 'permis_expire_bientot', title: '4 permis', count: 4 },
        { ...ITEMS[0], id: 'carburant_suspect:groupe:3', type: 'carburant_suspect', category: 'carburant', title: '6 pleins', count: 6 },
      ],
    });
    screenWidth(1440);
    renderPage();

    expect(document.body.textContent).not.toMatch(/plus ancien/i);
    expect(document.body).toHaveTextContent('Échus depuis le 03/10/2026');
    expect(document.body).toHaveTextContent('Prochaine échéance le 03/10/2026');
    expect(document.body).toHaveTextContent('Dernier plein suspect le 03/10/2026');
  });

  it('opens the target from the whole card on mobile, named by its action and title, and marks it read', async () => {
    const user = userEvent.setup();
    renderPage();

    const cardLink = within(items()[0]).getByRole('link', { name: 'Voir le chauffeur : Non lue : Permis expiré : Jean Mbarga' });
    await user.click(cardLink);

    expect(h.markRead).toHaveBeenCalledWith('permis_expire:12:2026-10-03');
    expect(screen.getByTestId('location')).toHaveTextContent('/drivers/12');
  });

  it('gives the severity a distinct icon on mobile, still named for screen readers', () => {
    renderPage();

    const [critical, , , warning] = items();
    expect(within(critical).getByTestId('severite-mobile')).toHaveTextContent('Critique · Permis · Échu le 03/10/2026');
    expect(within(warning).getByTestId('severite-mobile')).toHaveTextContent('À surveiller · Bookings · En retard depuis le 18/06/2025');
    // Jamais tronqué : la date reste lisible en entier.
    expect(within(warning).getByTestId('severite-mobile').querySelector('.truncate')).toBeNull();
  });

  it('keeps the action link with its words on larger screens', () => {
    renderPage();

    expect(within(items()[0]).getByRole('link', { name: 'Voir le chauffeur' })).toHaveAttribute('href', '/drivers/12');
  });
});

describe('Notifications — voir les notifications précédentes', () => {
  const more = () => screen.queryByRole('button', { name: /^Voir les notifications précédentes/ });

  it('shows 5 notifications on a phone, then 5 more on each request', async () => {
    const user = userEvent.setup();
    mockHook({ notifications: many(12) });
    renderPage();

    expect(items()).toHaveLength(5);
    expect(more()).toHaveAccessibleName('Voir les notifications précédentes (7 restantes)');

    await user.click(more());
    expect(items()).toHaveLength(10);
    expect(screen.getByTestId('location')).toHaveTextContent('/notifications?plus=1');
    // Le focus va à la première notification ajoutée.
    expect(items()[5]).toHaveFocus();

    await user.click(more());
    expect(items()).toHaveLength(12);
    expect(more()).not.toBeInTheDocument();
  });

  it('adapts the number shown to the screen: 8 on a tablet, 10 on a computer', () => {
    mockHook({ notifications: many(30) });
    screenWidth(768);
    const { unmount } = renderPage();
    expect(items()).toHaveLength(8);
    unmount();

    screenWidth(1440);
    renderPage();
    expect(items()).toHaveLength(10);
  });

  it('lists « Nouveau » first, then « Plus tôt », across the pages', () => {
    mockHook({ notifications: [...many(3, true).map((n) => ({ ...n, id: `${n.id}:lu` })), ...many(4)] });
    renderPage();

    expect(section('Nouveau')).toHaveLength(4);
    expect(section('Plus tôt')).toHaveLength(1);
  });

  it('keeps the shown pages in the URL, cleaned', () => {
    mockHook({ notifications: many(12) });
    renderPage('/notifications?plus=1');
    expect(items()).toHaveLength(10);
  });

  it('never fails on a hand-edited URL', () => {
    mockHook({ notifications: many(12) });
    for (const value of ['abc', '-2', '1.5', '99999']) {
      const { unmount } = renderPage(`/notifications?plus=${value}`);
      expect(items().length).toBeGreaterThanOrEqual(5);
      unmount();
    }
  });

  it('starts again from the first page when the filter changes', async () => {
    const user = userEvent.setup();
    mockHook({ notifications: many(12) });
    renderPage('/notifications?plus=1');

    await user.click(screen.getByRole('button', { name: /^Non lues/ }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/notifications\?filtre=non-lues$/);
    expect(items()).toHaveLength(5);
  });

  it('shows no button when everything fits', () => {
    renderPage();

    expect(more()).not.toBeInTheDocument();
  });
});

describe('Notifications — filtres', () => {
  it('offers « all », « unread » and only the categories present, with counts', () => {
    renderPage();

    const filters = within(screen.getByRole('group', { name: 'Filtrer les notifications' })).getAllByRole('button');
    expect(filters.map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([
      ['Toutes4', 'true'],
      ['Non lues3', 'false'],
      ['Permis1', 'false'],
      ['Bookings1', 'false'],
      ['Compte2', 'false'],
    ]);
  });

  it('files the changes made by another account under the module of the record, in the menu order', async () => {
    const user = userEvent.setup();
    const changed = (id, category, title) => ({ ...ITEMS[3], id, type: `${category}_modifie`, category, severity: 'info', title });
    mockHook({
      notifications: [
        changed('chauffeur_modifie:3:83', 'chauffeurs', 'Chauffeur Jean Mbarga modifié par Paul Superviseur'),
        changed('conteneur_modifie:5:91', 'conteneurs', 'Conteneur MSCU1234567 modifié par Paul Superviseur'),
        changed('vehicule_modifie:7:82', 'vehicules', 'Véhicule TRSRLT0018 modifié par Paul Superviseur'),
        changed('client_modifie:12:81', 'clients', 'Client SOCAMAR modifié par Paul Superviseur'),
      ],
    });
    renderPage();

    const filters = within(screen.getByRole('group', { name: 'Filtrer les notifications' })).getAllByRole('button');
    expect(filters.map((button) => button.textContent)).toEqual(['Toutes4', 'Non lues4', 'Conteneurs1', 'Clients1', 'Véhicules1', 'Chauffeurs1']);
    await user.click(screen.getByRole('button', { name: /^Véhicules/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/notifications?filtre=vehicules');
    expect(titles(items())).toEqual(['Non lue : Véhicule TRSRLT0018 modifié par Paul Superviseur']);
    expect(items()[0]).toHaveTextContent('Véhicules');
  });

  it('files a shared import file under « Imports », with its link to the history', () => {
    mockHook({
      notifications: [
        { ...ITEMS[3], id: 'fichier_partage:9', type: 'fichier_partage', category: 'imports', severity: 'info', title: 'Fichier partagé avec vous : suivi.xlsx', link: { to: '/import?partage=moi', label: 'Voir les fichiers partagés' } },
      ],
    });
    renderPage();

    const filters = within(screen.getByRole('group', { name: 'Filtrer les notifications' })).getAllByRole('button');
    expect(filters.map((button) => button.textContent)).toEqual(['Toutes1', 'Non lues1', 'Imports1']);
    expect(items()[0]).toHaveTextContent('Imports');
  });

  it('filters through the URL (shareable, back button)', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^Non lues/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/notifications?filtre=non-lues');
    expect(screen.queryByText('44 bookings en retard')).not.toBeInTheDocument();
    expect(screen.getByText('Permis expiré : Jean Mbarga')).toBeInTheDocument();
  });

  it('ignores an unknown filter from the URL', () => {
    renderPage('/notifications?filtre=pirate');

    expect(screen.getByRole('button', { name: /^Toutes/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says when a filter is empty and goes back to all', async () => {
    const user = userEvent.setup();
    mockHook({ notifications: ITEMS.map((n) => ({ ...n, read: true })) });
    renderPage('/notifications?filtre=non-lues');

    expect(screen.getByText('Aucune notification non lue.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voir toutes les notifications' }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/notifications$/);
  });
});

describe('Notifications — états', () => {
  it('celebrates an empty list: everything is in order', () => {
    mockHook({ notifications: [] });
    renderPage();

    expect(screen.getByRole('heading', { name: 'Tout est en ordre' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filtrer les notifications' })).not.toBeInTheDocument();
  });

  it('warns when some checks could not be done, with a retry', async () => {
    const user = userEvent.setup();
    mockHook({ incomplete: true });
    renderPage();

    const warning = screen.getByRole('status', { name: 'Vérifications incomplètes' });
    expect(warning).toHaveTextContent('Certaines vérifications n’ont pas pu être faites');
    await user.click(within(warning).getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });

  it('shows a skeleton while loading', () => {
    mockHook({ notifications: [], isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des notifications' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tout est en ordre' })).not.toBeInTheDocument();
  });

  it('shows the error in French with a retry', async () => {
    const user = userEvent.setup();
    mockHook({ notifications: [], isError: true, error: new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.') });
    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(h.refetch).toHaveBeenCalled();
  });
});
