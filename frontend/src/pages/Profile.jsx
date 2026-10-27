import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AlertIcon, CheckCircleIcon, ChevronRightIcon, SettingsIcon } from '../components/icons';
import { PROFILE_SECTIONS, forgetSection, rememberSection, rememberedSection } from '../components/profile/sections';
import Breadcrumbs from '../components/Breadcrumbs';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../hooks/useNotifications';
import { initials, roleLabel } from '../utils/access';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';

// Anciens liens « /profil?section=… » (onglets d'avant) : ils mènent à la page qui les remplace.
const LEGACY_SECTIONS = { infos: '/profil/informations', 'mot-de-passe': '/profil/securite', acces: '/profil/acces' };

function StatusBadge({ temporary }) {
  const { t } = useTranslation('profile');
  const Icon = temporary ? AlertIcon : CheckCircleIcon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        temporary ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {temporary ? t('hub.status.temporary') : t('hub.status.active')}
    </span>
  );
}

function SectionRow({ section, unread }) {
  const { t } = useTranslation('profile');
  const { Icon, key, to } = section;

  return (
    <li>
      <Link
        to={to}
        data-section={to}
        onClick={() => rememberSection(to)}
        className={`group flex min-h-18 items-center gap-4 px-4 py-3.5 transition-colors duration-150 hover:bg-slate-50 focus-visible:ring-inset sm:px-6 ${FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200/70 transition-colors duration-150 group-hover:bg-slate-900 group-hover:text-white"
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-base font-semibold text-slate-900">{t(`menu.${key}.title`)}</p>
          <p className="text-sm text-pretty text-slate-500">{t(`menu.${key}.subtitle`)}</p>
        </div>
        {unread > 0 && (
          <>
            <span
              aria-hidden="true"
              className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-red-600 px-2 text-xs font-semibold tabular-nums text-white"
            >
              {unread > 99 ? '99+' : unread}
            </span>
            <span className="sr-only">, {t('unread', { count: unread })}</span>
          </>
        )}
        <ChevronRightIcon className="h-5 w-5 text-slate-400 transition-transform duration-150 group-hover:text-slate-700 motion-safe:group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

export default function Profile() {
  const { t } = useTranslation('profile');
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const [searchParams] = useSearchParams();
  const ids = useId();
  const listRef = useRef(null);

  // Retour d'une rubrique : le focus revient sur sa ligne (après celui que la mise en page donne au
  // contenu). La rubrique n'est oubliée qu'une fois le focus rendu : un effet relancé (mode strict de
  // React en développement) le rend quand même.
  useEffect(() => {
    const to = rememberedSection();
    if (!to) return undefined;
    const timer = setTimeout(() => {
      listRef.current?.querySelector(`[data-section="${CSS.escape(to)}"]`)?.focus();
      forgetSection();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const legacy = LEGACY_SECTIONS[searchParams.get('section')];
  if (legacy) return <Navigate to={legacy} replace />;
  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl">
      <Breadcrumbs items={[{ label: t('title') }]} />
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{t('title')}</h1>
      <p className="mt-1 text-sm text-slate-500">{t('intro')}</p>

      <div className="mt-6 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <section aria-labelledby={`${ids}-identite`} className="relative flex items-start gap-4 p-5 sm:items-center sm:gap-5 sm:p-6">
          <h2 id={`${ids}-identite`} className="sr-only">
            {t('identity')}
          </h2>
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-lg font-semibold tracking-wide text-white shadow-sm sm:h-16 sm:w-16 sm:text-xl"
          >
            {initials(user.full_name)}
          </span>
          <div className="min-w-0 flex-1 pr-10">
            <p className="truncate text-xl font-semibold tracking-tight text-slate-900">{user.full_name}</p>
            <p className="mt-0.5 truncate text-sm text-slate-600">{`${roleLabel(user.role)} · ${user.email}`}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <StatusBadge temporary={user.must_change_password === true} />
              {user.can_import && (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                  {t('importDelegated')}
                </span>
              )}
            </div>
          </div>
          <Link
            to="/profil/informations"
            aria-label={t('hub.settings')}
            className={`absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 sm:right-5 sm:top-1/2 sm:-translate-y-1/2 ${FOCUS_RING}`}
          >
            <SettingsIcon className="h-5 w-5" />
          </Link>
        </section>

        <ul ref={listRef} aria-label={t('hub.list')} className="divide-y divide-slate-100 border-t border-slate-100">
          {PROFILE_SECTIONS.map((section) => (
            <SectionRow key={section.key} section={section} unread={section.key === 'notifications' ? unreadCount : 0} />
          ))}
        </ul>
      </div>
    </div>
  );
}
