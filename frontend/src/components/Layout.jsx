import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { initials, roleLabel } from '../utils/access';
import ErrorBoundary from './ErrorBoundary';
import { BellIcon, LogOutIcon } from './icons';
import { useNotifications } from '../hooks/useNotifications';

// Chaque lien n'apparaît qu'avec la permission de la page (mêmes gardes que les routes).
const links = [
  { to: '/dashboard', label: 'Tableau de bord' },
  // Notifications : pour tous, chacun ne reçoit que ce que ses droits autorisent (serveur).
  { to: '/notifications', label: 'Notifications' },
  { to: '/bookings', label: 'Bookings', permission: 'bookings:read' },
  { to: '/containers', label: 'Conteneurs', permission: 'containers:read' },
  { to: '/clients', label: 'Clients', permission: 'clients:read' },
  { to: '/vehicles', label: 'Véhicules', permission: 'vehicles:read' },
  { to: '/drivers', label: 'Chauffeurs', permission: 'drivers:read' },
  { to: '/fuel', label: 'Carburant', permission: 'fuel:read' },
  { to: '/import', label: 'Import de fichiers', permission: 'imports:create' },
  { to: '/admin/users', label: 'Comptes', permission: 'users:read' },
];

// Au-delà de ce seuil (Tailwind lg), la barre latérale est affichée en permanence.
const DESKTOP_QUERY = '(min-width: 1024px)';
const MAIN_ID = 'contenu';
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70';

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
const unreadText = (count) => `${count} non lue${count > 1 ? 's' : ''}`;

function NavLinks({ items, onNavigate }) {
  return (
    <ul className="space-y-1">
      {items.map((link) => (
        <li key={link.to}>
          <NavLink
            to={link.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center rounded px-3 text-sm font-medium transition-colors ${FOCUS_RING} ${
                isActive ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <span className="min-w-0 flex-1 truncate">{link.label}</span>
            {link.badge > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="ml-2 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold tabular-nums text-white"
                >
                  {badgeText(link.badge)}
                </span>
                <span className="sr-only">, {unreadText(link.badge)}</span>
              </>
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function LogoutButton({ onLogout }) {
  return (
    <button
      type="button"
      onClick={onLogout}
      className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded px-3 text-left text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white ${FOCUS_RING}`}
    >
      <LogOutIcon className="h-4 w-4" />
      Déconnexion
    </button>
  );
}

// Compte connecté : avatar, nom et rôle ; mène à « Mon profil ».
function AccountLink({ user, onNavigate }) {
  return (
    <NavLink
      to="/profil"
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex min-h-11 items-center gap-3 rounded px-2 py-2 transition-colors ${FOCUS_RING} ${
          isActive ? 'bg-slate-700' : 'hover:bg-slate-800'
        }`
      }
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-xs font-semibold tracking-wide text-white ring-1 ring-white/10"
      >
        {initials(user?.full_name)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="sr-only">Mon profil : </span>
        <span className="truncate text-sm font-medium text-white">{user?.full_name}</span>
        <span className="truncate text-xs text-slate-400">{roleLabel(user?.role)}</span>
      </span>
    </NavLink>
  );
}

export default function Layout() {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const drawerId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const mainRef = useRef(null);
  const firstRender = useRef(true);

  const { unreadCount } = useNotifications();
  const visibleLinks = links
    .filter((link) => !link.permission || can(link.permission))
    .map((link) => (link.to === '/notifications' ? { ...link, badge: unreadCount } : link));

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
        Aller au contenu
      </a>

      {/* Grand écran : barre latérale permanente */}
      <aside
        aria-label="Barre latérale"
        className="hidden bg-slate-900 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col"
      >
        <div className="border-b border-slate-700 px-4 py-5 text-lg font-semibold">SOBRO Logistics</div>
        <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-2 py-4">
          <NavLinks items={visibleLinks} />
        </nav>
        <div className="space-y-1 border-t border-slate-700 p-2">
          <AccountLink user={user} />
          <LogoutButton onLogout={logout} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile et tablette : barre du haut + menu */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-slate-900 px-2 text-white shadow lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Ouvrir le menu"
            aria-expanded={menuOpen}
            aria-controls={drawerId}
            onClick={() => setMenuOpen(true)}
            className={`inline-flex h-11 w-11 items-center justify-center rounded transition-colors hover:bg-slate-800 ${FOCUS_RING}`}
          >
            <MenuIcon />
          </button>
          <span className="min-w-0 flex-1 truncate text-base font-semibold">SOBRO Logistics</span>
          <NavLink
            to="/notifications"
            aria-label={unreadCount > 0 ? `Notifications, ${unreadText(unreadCount)}` : 'Notifications'}
            className={`relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded transition-colors hover:bg-slate-800 ${FOCUS_RING}`}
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
          <NavLink
            to="/profil"
            aria-label="Mon profil"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded transition-colors hover:bg-slate-800 ${FOCUS_RING}`}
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
            aria-label="Menu principal"
            onKeyDown={trapFocus}
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-slate-900 text-white shadow-xl transition-transform duration-200 ease-out starting:-translate-x-full motion-reduce:transition-none"
          >
            <div className="flex h-14 items-center justify-between gap-2 border-b border-slate-700 pl-4 pr-2">
              <span className="truncate text-base font-semibold">SOBRO Logistics</span>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Fermer le menu"
                onClick={closeMenu}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded transition-colors hover:bg-slate-800 ${FOCUS_RING}`}
              >
                <CloseIcon />
              </button>
            </div>
            <nav aria-label="Menu de navigation" className="flex-1 overflow-y-auto px-2 py-4">
              <NavLinks items={visibleLinks} onNavigate={() => setMenuOpen(false)} />
            </nav>
            <div className="space-y-1 border-t border-slate-700 p-2">
              <AccountLink user={user} onNavigate={() => setMenuOpen(false)} />
              <LogoutButton onLogout={logout} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
