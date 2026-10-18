import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import OriginLink from '../components/OriginLink';
import { useNotifications } from '../hooks/useNotifications';
import { DESKTOP_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { ACTION_TONES } from '../components/actionTones';
import {
  AlertIcon,
  ArrowRightIcon,
  BellIcon,
  CalendarIcon,
  CheckCheckIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  ContainerIcon,
  FuelIcon,
  IdCardIcon,
  InfoIcon,
  RefreshIcon,
  ShieldIcon,
  TruckIcon,
  UploadIcon,
  UserIcon,
  UsersIcon,
} from '../components/icons';
import { formatDate, formatDateTime } from '../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors duration-150 ${FOCUS_RING}`;
// Boutons clairs (fond blanc, bordure et texte teintés), comme les actions des autres modules.
const LIGHT_BUTTON =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border bg-white text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1';

// Gravité : toujours un libellé et une icône, la couleur n'est jamais seule à porter le sens.
// Textes 700/800 sur fond 50 : contraste ≥ 4,5:1.
const SEVERITIES = {
  critical: { label: 'Critique', Icon: AlertIcon, iconText: 'text-red-600', tile: 'bg-red-50 text-red-600 ring-red-100', chip: 'bg-red-50 text-red-700 ring-red-600/20' },
  warning: { label: 'À surveiller', Icon: ClockIcon, iconText: 'text-amber-600', tile: 'bg-amber-50 text-amber-700 ring-amber-100', chip: 'bg-amber-50 text-amber-800 ring-amber-600/20' },
  info: { label: 'Information', Icon: InfoIcon, iconText: 'text-sky-600', tile: 'bg-sky-50 text-sky-700 ring-sky-100', chip: 'bg-sky-50 text-sky-800 ring-sky-600/20' },
};

// Ordre des filtres : celui du menu, puis le compte. Les enregistrements modifiés par un autre
// compte prennent la catégorie de leur module (conteneurs, clients, véhicules…).
const CATEGORIES = [
  { id: 'permis', label: 'Permis', Icon: ShieldIcon },
  { id: 'bookings', label: 'Bookings', Icon: CalendarIcon },
  { id: 'conteneurs', label: 'Conteneurs', Icon: ContainerIcon },
  { id: 'clients', label: 'Clients', Icon: UsersIcon },
  { id: 'vehicules', label: 'Véhicules', Icon: TruckIcon },
  { id: 'chauffeurs', label: 'Chauffeurs', Icon: IdCardIcon },
  { id: 'carburant', label: 'Carburant', Icon: FuelIcon },
  { id: 'imports', label: 'Imports', Icon: UploadIcon },
  { id: 'compte', label: 'Compte', Icon: UserIcon },
];
const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((category) => [category.id, category]));
const FILTER_IDS = ['toutes', 'non-lues', ...CATEGORIES.map((category) => category.id)];

// Notifications affichées d'abord, puis à chaque « Voir les notifications précédentes » : de quoi
// remplir l'écran sans long défilement (téléphone, tablette, ordinateur).
const TABLET_QUERY = '(min-width: 640px)';
const PAGE_SIZE = { phone: 5, tablet: 8, desktop: 10 };

const doualaTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Date utile de chaque notification, en clair (« Échu le 03/10/2026 »), jamais tronquée. */
function dateLabel({ type, date, count }) {
  const grouped = count > 1;
  if (type === 'permis_expire') return `${grouped ? 'Échus depuis le' : 'Échu le'} ${formatDate(date)}`;
  if (type === 'permis_expire_bientot') return `${grouped ? 'Prochaine échéance le' : 'Échéance le'} ${formatDate(date)}`;
  if (type === 'booking_retard') return `${grouped ? 'En retard depuis le' : 'Fin prévue le'} ${formatDate(date)}`;
  if (type === 'carburant_suspect') return `${grouped ? 'Dernier plein suspect le' : 'Plein du'} ${formatDate(date)}`;
  return formatDateTime(date);
}

function unreadLabel(unread, total) {
  if (total === 0) return 'Aucune notification';
  if (unread === 0) return 'Tout est lu';
  return `${unread} non lue${unread > 1 ? 's' : ''} sur ${total}`;
}

/** Nombre de pages supplémentaires demandé par l'URL (`?plus=`), nettoyé : 0 si invalide. */
function extraPages(value) {
  return /^\d{1,3}$/.test(value ?? '') ? Number(value) : 0;
}

/**
 * Notifications « nouvelles » pendant cette visite : non lues à leur arrivée sur la page. Elles
 * restent sous « Nouveau » une fois lues (seule leur pastille disparaît), rien ne saute sous le
 * doigt ; à la visite suivante, elles passent sous « Plus tôt ».
 */
function useNewThisVisit(notifications) {
  const [seen, setSeen] = useState(() => new Set());
  const arrived = notifications.filter((item) => !item.read && !seen.has(item.id)).map((item) => item.id);
  if (arrived.length === 0) return seen;
  // Mise à jour pendant le rendu (motif React « état dérivé ») : pas d'affichage intermédiaire.
  const next = new Set([...seen, ...arrived]);
  setSeen(next);
  return next;
}

export default function Notifications() {
  const { notifications, unreadCount, incomplete, generatedAt, isLoading, isFetching, isError, error, refetch, markRead, markAllRead } =
    useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('filtre');
  const filter = FILTER_IDS.includes(requested) ? requested : 'toutes';

  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const pageSize = isDesktop ? PAGE_SIZE.desktop : isTablet ? PAGE_SIZE.tablet : PAGE_SIZE.phone;

  const newIds = useNewThisVisit(notifications);
  const listRef = useRef(null);
  const focusIndex = useRef(null);

  // Changer de filtre repart de la première page.
  const setFilter = (id) => setSearchParams(id === 'toutes' ? {} : { filtre: id }, { replace: true });

  const presentCategories = CATEGORIES.filter((category) => notifications.some((item) => item.category === category.id));
  const filters = [
    { id: 'toutes', label: 'Toutes', count: notifications.length },
    { id: 'non-lues', label: 'Non lues', count: unreadCount },
    ...presentCategories.map((category) => ({ id: category.id, label: category.label, count: notifications.filter((item) => item.category === category.id).length })),
  ];

  const visible = notifications.filter((item) => {
    if (filter === 'toutes') return true;
    if (filter === 'non-lues') return !item.read;
    return item.category === filter;
  });

  // Pages affichées : celles de l'URL, sans dépasser la dernière.
  const lastExtra = Math.max(0, Math.ceil(visible.length / pageSize) - 1);
  const extra = Math.min(extraPages(searchParams.get('plus')), lastExtra);
  const shown = Math.min(visible.length, pageSize * (extra + 1));
  const remaining = visible.length - shown;

  const fresh = visible.filter((item) => newIds.has(item.id));
  const earlier = visible.filter((item) => !newIds.has(item.id));
  const freshShown = fresh.slice(0, shown);
  const earlierShown = earlier.slice(0, shown - freshShown.length);

  const showMore = () => {
    focusIndex.current = shown;
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.set('plus', String(extra + 1));
        return next;
      },
      { replace: true }
    );
  };

  // Après « Voir les notifications précédentes » : le focus va à la première notification ajoutée.
  useEffect(() => {
    if (focusIndex.current === null) return;
    listRef.current?.querySelectorAll('article')[focusIndex.current]?.focus();
    focusIndex.current = null;
  }, [shown]);

  return (
    <div className="mx-auto max-w-4xl">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-40 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{unreadLabel(unreadCount, notifications.length)}</span>
                {generatedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Vérifiées à {doualaTime.format(new Date(generatedAt))}</span>
                  </>
                )}
              </>
            )}
          </p>
        </div>
        {/* Mobile : « Actualiser » en icône (nom accessible inchangé), l’action principale sur le reste. */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Actualiser les notifications"
            title="Actualiser"
            className={`${BUTTON} w-11 shrink-0 border border-slate-300 bg-white px-0 text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70 sm:w-auto sm:px-4`}
          >
            <RefreshIcon className={`h-4 w-4 ${isFetching ? 'motion-safe:animate-spin' : ''}`} />
            <span className="hidden sm:inline">Actualiser</span>
          </button>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0}
            className={`${BUTTON} flex-1 whitespace-nowrap bg-slate-900 text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-slate-900 sm:flex-none`}
          >
            <CheckCheckIcon className="h-4 w-4" />
            Tout marquer comme lu
          </button>
        </div>
      </header>

      {incomplete && !isError && (
        <div
          role="status"
          aria-label="Vérifications incomplètes"
          className="mt-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center"
        >
          <AlertIcon className="h-5 w-5 shrink-0 text-amber-700" />
          <p className="flex-1">Certaines vérifications n’ont pas pu être faites : la liste peut être incomplète.</p>
          <button type="button" onClick={() => refetch()} className={`${BUTTON} border border-amber-300 bg-white text-amber-900 hover:bg-amber-100`}>
            Réessayer
          </button>
        </div>
      )}

      {isError ? (
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les notifications.'}</p>
          <button type="button" onClick={() => refetch()} className={`${BUTTON} mt-3 border border-red-300 bg-white text-red-700 hover:bg-red-100`}>
            Réessayer
          </button>
        </div>
      ) : isLoading ? (
        <ListSkeleton />
      ) : notifications.length === 0 ? (
        <AllClear />
      ) : (
        <>
          {/* Mobile : une seule ligne qui défile horizontalement (bord à bord) ; au-delà, retour à la ligne. */}
          <div
            role="group"
            aria-label="Filtrer les notifications"
            className="-mx-4 mt-6 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {filters.map((item) => {
              const pressed = item.id === filter;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setFilter(item.id)}
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer snap-start items-center gap-2 rounded-full px-4 text-sm font-medium ring-1 ring-inset transition-colors duration-150 sm:min-h-9 ${FOCUS_RING} ${
                    pressed ? 'bg-sky-50 text-sky-800 ring-sky-300' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                  <span className={`min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums ${pressed ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'}`}>
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <p className="text-sm text-slate-600">{filter === 'non-lues' ? 'Aucune notification non lue.' : 'Aucune notification dans cette catégorie.'}</p>
              <button type="button" onClick={() => setFilter('toutes')} className={`${BUTTON} mt-4 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
                Voir toutes les notifications
              </button>
            </div>
          ) : (
            <div ref={listRef}>
              {freshShown.length > 0 && <Section title="Nouveau" items={freshShown} markRead={markRead} />}
              {earlierShown.length > 0 && <Section title="Plus tôt" items={earlierShown} markRead={markRead} />}
              {remaining > 0 && (
                <button
                  type="button"
                  onClick={showMore}
                  aria-label={`Voir les notifications précédentes (${remaining} restante${remaining > 1 ? 's' : ''})`}
                  className={`${LIGHT_BUTTON} ${ACTION_TONES.neutral.card} mt-4 min-h-11 w-full px-4`}
                >
                  Voir les notifications précédentes
                  <span className="min-w-5 rounded-full bg-slate-100 px-1.5 text-center text-xs tabular-nums text-slate-600" aria-hidden="true">
                    {remaining}
                  </span>
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Section({ title, items, markRead }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-6">
      <h2 id={headingId} className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </h2>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id}>
            <NotificationItem item={item} markRead={markRead} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Carte de notification. Non lue : pastille bleue à son extrémité droite (disparaît une fois
 * lue ; une lecture est définitive). Gravité toujours écrite ou portée par une icône de forme
 * distincte, jamais par la couleur seule.
 * - Mobile : compacte ; toute la carte ouvre la cible (lien couvrant, nommé par l'action et le
 *   titre) et la marque lue ; message sur deux lignes.
 * - Grand écran : puce de gravité, catégorie et dates en clair ; « Voir … » et, tant qu'elle
 *   est non lue, « Marquer comme lue » (boutons clairs).
 */
function NotificationItem({ item, markRead }) {
  const titleId = useId();
  const openRef = useRef(null);
  const severity = SEVERITIES[item.severity] ?? SEVERITIES.info;
  const category = CATEGORY_BY_ID[item.category];
  const Icon = category?.Icon ?? BellIcon;
  const SeverityIcon = severity.Icon;
  const { read } = item;
  // Ouvrir la cible la marque lue (rien à envoyer si elle l'est déjà).
  const openTarget = () => {
    if (!read) markRead(item.id);
  };
  // Le bouton disparaît une fois la notification lue : le focus passe au lien de la carte.
  const markAsRead = () => {
    markRead(item.id);
    openRef.current?.focus();
  };

  return (
    <article
      aria-labelledby={titleId}
      tabIndex={-1}
      className={`relative flex gap-3 rounded-xl border p-3.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:gap-4 sm:p-5 ${
        read ? 'border-slate-200 bg-white/60' : 'border-slate-200 bg-white shadow-sm'
      }`}
    >
      {/* Mobile : toute la carte ouvre la cible. */}
      <OriginLink
        to={item.link.to}
        onClick={openTarget}
        aria-label={`${item.link.label} : ${read ? '' : 'Non lue : '}${item.title}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 sm:hidden"
      />
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset sm:h-10 sm:w-10 ${severity.tile}`}
        aria-hidden="true"
      >
        <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
      </span>

      <div className="min-w-0 flex-1">
        {/* Grand écran : gravité, catégorie et dates en clair. */}
        <p className="hidden flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:flex">
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ring-1 ring-inset ${severity.chip}`}>{severity.label}</span>
          <span className="text-slate-500">
            {category?.label ?? 'Général'} · {dateLabel(item)}
            {read && item.read_at && <> · Lue le {formatDateTime(item.read_at)}</>}
          </span>
        </p>

        <h3
          id={titleId}
          className={`break-words text-sm leading-5 sm:mt-1.5 sm:text-base sm:leading-6 ${read ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}
        >
          {!read && <span className="sr-only">Non lue : </span>}
          {item.title}
        </h3>
        <p className={`mt-0.5 line-clamp-2 break-words text-sm sm:mt-1 sm:line-clamp-none ${read ? 'text-slate-500' : 'text-slate-600'}`}>
          {item.message}
        </p>

        {/* Mobile : gravité en icône (forme distincte, libellé lu) et date utile. */}
        <p data-testid="severite-mobile" className="mt-2 flex items-center gap-1.5 text-xs text-slate-500 sm:hidden">
          <SeverityIcon className={`h-3.5 w-3.5 shrink-0 ${severity.iconText}`} />
          <span className="sr-only">
            {severity.label} · {category?.label ?? 'Général'} ·{' '}
          </span>
          <span className="min-w-0">{dateLabel(item)}</span>
        </p>

        {/* Grand écran : actions avec leur texte, en boutons clairs. */}
        <div className="mt-3 hidden flex-wrap gap-2 sm:flex">
          <OriginLink
            ref={openRef}
            to={item.link.to}
            onClick={openTarget}
            className={`${LIGHT_BUTTON} ${ACTION_TONES.view.card} min-h-9 gap-1.5 px-3.5`}
          >
            {item.link.label}
            <ArrowRightIcon className="h-4 w-4" />
          </OriginLink>
          {!read && (
            <button
              type="button"
              onClick={markAsRead}
              aria-label={`Marquer « ${item.title} » comme lue`}
              className={`${LIGHT_BUTTON} ${ACTION_TONES.neutral.card} min-h-9 gap-1.5 px-3.5`}
            >
              <CheckIcon className="h-4 w-4" />
              Marquer comme lue
            </button>
          )}
        </div>
      </div>

      {/* Extrémité droite : pastille « non lue » (le titre le dit aux lecteurs d'écran). */}
      <span className="flex w-2.5 shrink-0 items-center" aria-hidden="true">
        {!read && <span data-testid="pastille-non-lue" className="h-2.5 w-2.5 rounded-full bg-sky-500" />}
      </span>
    </article>
  );
}

function AllClear() {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100" aria-hidden="true">
        <CheckCircleIcon className="h-7 w-7" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-slate-900">Tout est en ordre</h2>
      <p className="mt-1 max-w-sm text-sm text-slate-500">
        Aucune alerte ne concerne vos accès pour le moment. Les vérifications sont refaites à chaque ouverture et toutes les 5 minutes.
      </p>
    </div>
  );
}

// Squelette à la forme exacte des notifications : rien ne saute à l'arrivée des données.
function ListSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des notifications" className="mt-6">
      <span className="sr-only">Chargement des notifications…</span>
      <div aria-hidden="true">
        <div className="flex gap-2">
          {['w-16', 'w-24', 'w-20'].map((width) => (
            <div key={width} className={`h-9 rounded-full bg-slate-200 motion-safe:animate-pulse ${width}`} />
          ))}
        </div>
        <div className="mt-6 space-y-3">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex gap-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200 motion-safe:animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className={`h-4 w-40 ${bar}`} />
                <div className={`h-5 w-2/3 ${bar}`} />
                <div className="h-4 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
                <div className="h-9 w-40 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
