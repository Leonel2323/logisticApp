import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { initials, roleLabel } from '../utils/access';
import ErrorBoundary from './ErrorBoundary';
import {
  BellIcon,
  BuildingIcon,
  CalendarIcon,
  ContainerIcon,
  DashboardIcon,
  DocumentIcon,
  FuelIcon,
  IdCardIcon,
  LogOutIcon,
  PanelLeftIcon,
  SettingsIcon,
  TagIcon,
  TruckIcon,
  UploadIcon,
  UserCogIcon,
  UsersIcon,
} from './icons';
import { dashboardHref } from '../utils/dashboardReturn';
import { useNotifications } from '../hooks/useNotifications';

// Chaque lien n'apparaît qu'avec la permission de la page (mêmes gardes que les routes), groupé par
// métier ; un groupe sans lien permis disparaît, titre compris. Libellés : clés de nav.json, dans la
// langue en cours. Les rubriques de « Mon profil » (informations, sécurité, notifications, compte,
// téléchargements, accès) n'ont pas de lien ici : elles s'ouvrent depuis le profil. Seule la cloche
// des alertes reste à portée.
const GROUPS = [
  { key: 'home', links: [{ to: '/dashboard', labelKey: 'links.dashboard', icon: DashboardIcon, shortcut: 'G D' }] },
  {
    key: 'operations',
    links: [
      { to: '/bookings', labelKey: 'links.bookings', permission: 'bookings:read', icon: CalendarIcon },
      { to: '/containers', labelKey: 'links.containers', permission: 'containers:read', icon: ContainerIcon },
      { to: '/clients', labelKey: 'links.clients', permission: 'clients:read', icon: UsersIcon },
    ],
  },
  {
    key: 'billing',
    links: [
      { to: '/facturation/dossiers', labelKey: 'links.billingFiles', permission: 'billing:read', icon: DocumentIcon },
      { to: '/facturation/catalogue', labelKey: 'links.billingItems', permission: 'billing_items:read', icon: TagIcon },
      { to: '/facturation/tiers', labelKey: 'links.thirdParties', permission: 'third_parties:read', icon: BuildingIcon },
      { to: '/facturation/parametres', labelKey: 'links.billingSettings', permission: 'settings:read', icon: SettingsIcon },
    ],
  },
  {
    key: 'fleet',
    links: [
      { to: '/vehicles', labelKey: 'links.vehicles', permission: 'vehicles:read', icon: TruckIcon },
      { to: '/drivers', labelKey: 'links.drivers', permission: 'drivers:read', icon: IdCardIcon },
      { to: '/fuel', labelKey: 'links.fuel', permission: 'fuel:read', icon: FuelIcon },
    ],
  },
  {
    key: 'administration',
    links: [
      { to: '/import', labelKey: 'links.import', permission: 'imports:create', icon: UploadIcon },
      { to: '/admin/users', labelKey: 'links.accounts', permission: 'users:read', icon: UserCogIcon },
    ],
  },
];

// Barre latérale réduite à un rail d'icônes (grand écran) : choix mémorisé sur cet appareil.
const COLLAPSED_KEY = 'sobro:sidebar-collapsed';
// Raccourci « G puis D » : délai laissé entre les deux touches.
const SHORTCUT_DELAY_MS = 1500;

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed) {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Stockage refusé : le choix vaut pour la page en cours seulement.
  }
}

// Champ de saisie : les touches y sont du texte, jamais un raccourci.
const isTyping = (target) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

// Au-delà de ce seuil (Tailwind lg), la barre latérale est affichée en permanence.
const DESKTOP_QUERY = '(min-width: 1024px)';
const MAIN_ID = 'contenu';
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70';
// Rail réduit : le libellé devient une infobulle à droite de l'icône (survol ou focus clavier). Il reste
// dans le lien, donc lu par les lecteurs d'écran.
const RAIL_TOOLTIP =
  'pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none';

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
      <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
      <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

// Badge de notifications : « 9+ » au-delà, le nombre exact restant lu en clair.
const badgeText = (count) => (count > 9 ? '9+' : String(count));

// Cloche des alertes : à côté du nom de l'application (barre latérale) ou de la barre du haut (mobile).
function NotificationBell({ unreadCount }) {
  const { t } = useTranslation('nav');
  return (
    <NavLink
      to="/notifications"
      aria-label={unreadCount > 0 ? t('notificationsUnread', { unread: t('unread', { count: unreadCount }) }) : t('notifications')}
      className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/10 ${FOCUS_RING}`}
    >
      <BellIcon className="h-5 w-5" />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute right-1 top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-semibold leading-none tabular-nums text-white ring-2 ring-slate-900"
        >
          {badgeText(unreadCount)}
        </span>
      )}
    </NavLink>
  );
}

/** Libellé d'un élément du menu : texte normal, ou infobulle quand le rail est réduit. */
function ItemLabel({ collapsed, children }) {
  return <span className={collapsed ? RAIL_TOOLTIP : 'min-w-0 flex-1 truncate'}>{children}</span>;
}

function NavItem({ link, collapsed, onNavigate }) {
  const { t } = useTranslation('nav');
  const Icon = link.icon;
  const to = link.to === '/dashboard' ? dashboardHref() : link.to;
  return (
    <NavLink
      to={to}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group relative flex min-h-11 items-center gap-3 rounded-lg text-sm font-medium transition-colors duration-150 ${FOCUS_RING} ${
          collapsed ? 'justify-center px-0' : 'px-3'
        } ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`
      }
    >
      {({ isActive }) => (
        <>
          <span className="flex shrink-0 items-center">
            <Icon className={`h-5 w-5 transition-colors ${isActive ? 'text-sky-300' : 'text-slate-400 group-hover:text-slate-200'}`} />
          </span>
          <ItemLabel collapsed={collapsed}>{t(link.labelKey)}</ItemLabel>
          {link.shortcut && !collapsed && (
            // Raccourci affiché au survol (grand écran) ; dessiné en CSS pour ne pas entrer dans le nom du lien.
            <span
              aria-hidden="true"
              data-shortcut={link.shortcut}
              className="hidden rounded border border-white/15 px-1.5 py-0.5 font-mono text-[11px] leading-none text-slate-400 opacity-0 transition-opacity after:content-[attr(data-shortcut)] group-hover:opacity-100 group-focus-visible:opacity-100 lg:inline"
            />
          )}
          {/* Repère de la page courante : un trait à gauche, en plus du fond (jamais la couleur seule). */}
          {isActive && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.75 rounded-r-full bg-sky-400" />}
        </>
      )}
    </NavLink>
  );
}

// Les groupes n'ont pas de titre visible (place gagnée) : un trait fin les sépare, et leur nom reste
// annoncé par les lecteurs d'écran.
function NavGroups({ groups, collapsed = false, onNavigate }) {
  const { t } = useTranslation('nav');
  return (
    <div>
      {groups.map((group) => {
        const titled = group.key !== 'home';
        return (
          <div key={group.key}>
            {titled && <div aria-hidden="true" data-testid="nav-separator" className="mx-3 my-3 h-px bg-white/10" />}
            <ul className="space-y-0.5" aria-label={titled ? t(`groups.${group.key}`) : undefined}>
              {group.links.map((link) => (
                <li key={link.to}>
                  <NavItem link={link} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Nom de l'application : ramène au tableau de bord (avec la période choisie). */
function Brand({ collapsed = false, compact = false }) {
  const { t } = useTranslation('nav');
  return (
    <Link
      to={dashboardHref()}
      aria-label={t('brandHome')}
      className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg ${collapsed ? 'justify-center' : 'px-1'} ${FOCUS_RING}`}
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-sm font-bold tracking-tight text-slate-900 shadow-sm"
      >
        F
      </span>
      {!collapsed && (
        <span className={`min-w-0 truncate font-semibold tracking-tight ${compact ? 'text-base' : 'text-[15px]'}`}>
          FORTRANS <span className="font-normal text-slate-400">Logistics</span>
        </span>
      )}
    </Link>
  );
}

function LogoutButton({ onLogout, collapsed = false }) {
  const { t } = useTranslation('nav');
  return (
    <button
      type="button"
      onClick={onLogout}
      className={`group relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg text-left text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white ${
        collapsed ? 'justify-center' : 'px-3'
      } ${FOCUS_RING}`}
    >
      <LogOutIcon className="h-5 w-5 text-slate-400 group-hover:text-slate-200" />
      <ItemLabel collapsed={collapsed}>{t('logout')}</ItemLabel>
    </button>
  );
}

// Compte connecté : avatar, nom et rôle ; mène à « Mon profil ».
function AccountLink({ user, onNavigate, collapsed = false }) {
  const { t } = useTranslation('nav');
  return (
    <NavLink
      to="/profil"
      onClick={onNavigate}
      className={({ isActive }) =>
        `group relative flex min-h-11 items-center gap-3 rounded-lg py-2 transition-colors ${collapsed ? 'justify-center' : 'px-2'} ${FOCUS_RING} ${
          isActive ? 'bg-white/10' : 'hover:bg-white/5'
        }`
      }
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-xs font-semibold tracking-wide text-white ring-1 ring-white/10"
      >
        {initials(user?.full_name)}
      </span>
      <span className={collapsed ? RAIL_TOOLTIP : 'flex min-w-0 flex-col'}>
        <span className="sr-only">{t('myProfileLabel')}</span>
        <span className="truncate text-sm font-medium text-white">{user?.full_name}</span>
        {!collapsed && <span className="truncate text-xs text-slate-400">{roleLabel(user?.role)}</span>}
      </span>
    </NavLink>
  );
}

export default function Layout() {
  const { t } = useTranslation('nav');
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const drawerId = useId();
  const sidebarNavId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const mainRef = useRef(null);
  const firstRender = useRef(true);
  const pendingG = useRef(0);

  const { unreadCount } = useNotifications();
  const visibleGroups = GROUPS.map((group) => ({ ...group, links: group.links.filter((link) => !link.permission || can(link.permission)) })).filter(
    (group) => group.links.length > 0
  );

  const toggleCollapsed = () =>
    setCollapsed((current) => {
      writeCollapsed(!current);
      return !current;
    });

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  // Changement de page : on ferme le menu et on place le focus sur le contenu
  // (lecteurs d'écran), sauf au premier affichage.
  useEffect(() => {
    setMenuOpen(false);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [location.pathname]);

  // « G puis D » : retour au tableau de bord depuis n'importe quelle page (hors saisie, sans modificateur).
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) {
        pendingG.current = 0;
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'g') {
        pendingG.current = Date.now();
      } else if (key === 'd' && pendingG.current && Date.now() - pendingG.current <= SHORTCUT_DELAY_MS) {
        pendingG.current = 0;
        navigate(dashboardHref());
      } else {
        pendingG.current = 0;
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  // Menu ouvert : page figée, focus dans le tiroir, Échap pour fermer.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') closeMenu();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, closeMenu]);

  // Passage en grand écran (rotation, redimensionnement) : le tiroir n'a plus lieu d'être.
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const query = window.matchMedia(DESKTOP_QUERY);
    const handleChange = (event) => {
      if (event.matches) setMenuOpen(false);
    };
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Le focus clavier reste dans le tiroir tant qu'il est ouvert.
  function trapFocus(event) {
    if (event.key !== 'Tab') return;
    const focusables = [...event.currentTarget.querySelectorAll('a[href], button:not([disabled])')];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="flex min-h-dvh bg-slate-50">
      <a
        href={`#${MAIN_ID}`}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 focus:shadow"
      >
        {t('skipToContent')}
      </a>

      {/* Grand écran : barre latérale permanente, réductible en rail d'icônes */}
      <aside
        aria-label={t('sidebar')}
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`hidden bg-slate-900 text-white lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-dvh lg:shrink-0 lg:flex-col lg:transition-[width] lg:duration-200 lg:ease-out motion-reduce:lg:transition-none ${
          collapsed ? 'lg:w-18' : 'lg:w-64'
        }`}
      >
        <div className={`flex border-b border-white/10 py-3 ${collapsed ? 'flex-col items-center gap-1 px-2' : 'items-center justify-between gap-2 pl-3 pr-2'}`}>
          <Brand collapsed={collapsed} />
          <NotificationBell unreadCount={unreadCount} />
        </div>
        <nav
          id={sidebarNavId}
          aria-label={t('mainNavigation')}
          className={`flex-1 px-2 py-3 ${collapsed ? 'overflow-visible' : 'overflow-y-auto'}`}
        >
          <NavGroups groups={visibleGroups} collapsed={collapsed} />
        </nav>
        <div className="space-y-1 border-t border-white/10 p-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls={sidebarNavId}
            className={`group relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg text-left text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white ${
              collapsed ? 'justify-center' : 'px-3'
            } ${FOCUS_RING}`}
          >
            <PanelLeftIcon className="h-5 w-5" />
            <ItemLabel collapsed={collapsed}>{collapsed ? t('expand') : t('collapse')}</ItemLabel>
          </button>
          <AccountLink user={user} collapsed={collapsed} />
          <LogoutButton onLogout={logout} collapsed={collapsed} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile et tablette : barre du haut + menu */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-1 bg-slate-900 px-2 text-white shadow lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={t('openMenu')}
            aria-expanded={menuOpen}
            aria-controls={drawerId}
            onClick={() => setMenuOpen(true)}
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/10 ${FOCUS_RING}`}
          >
            <MenuIcon />
          </button>
          <div className="min-w-0 flex-1">
            <Brand compact />
          </div>
          <NotificationBell unreadCount={unreadCount} />
          <NavLink
            to="/profil"
            aria-label={t('myProfile')}
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/10 ${FOCUS_RING}`}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-700 text-xs font-semibold text-white ring-1 ring-white/10"
            >
              {initials(user?.full_name)}
            </span>
          </NavLink>
        </header>

        <main
          id={MAIN_ID}
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8"
        >
          {/* Une erreur de rendu reste dans la page ; changer de page la réinitialise. */}
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            data-testid="menu-backdrop"
            aria-hidden="true"
            onClick={closeMenu}
            className="absolute inset-0 bg-slate-900/60 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
          />
          <div
            id={drawerId}
            role="dialog"
            aria-modal="true"
            aria-label={t('mainMenu')}
            onKeyDown={trapFocus}
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-slate-900 text-white shadow-xl transition-transform duration-200 ease-out starting:-translate-x-full motion-reduce:transition-none"
          >
            <div className="flex h-14 items-center justify-between gap-2 border-b border-white/10 pl-3 pr-2">
              <Brand compact />
              <button
                ref={closeButtonRef}
                type="button"
                aria-label={t('closeMenu')}
                onClick={closeMenu}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/10 ${FOCUS_RING}`}
              >
                <CloseIcon />
              </button>
            </div>
            <nav aria-label={t('menuNavigation')} className="flex-1 overflow-y-auto px-2 py-3">
              <NavGroups groups={visibleGroups} onNavigate={() => setMenuOpen(false)} />
            </nav>
            <div className="space-y-1 border-t border-white/10 p-2">
              <AccountLink user={user} onNavigate={() => setMenuOpen(false)} />
              <LogoutButton onLogout={logout} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
