import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ProfilePage from '../../components/profile/ProfilePage';
import {
  ArrowInIcon,
  BanknoteIcon,
  BriefcaseIcon,
  CalendarIcon,
  ChevronDownIcon,
  ContainerIcon,
  FuelIcon,
  IdCardIcon,
  KeyIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TagIcon,
  TruckIcon,
  UploadIcon,
  UserCogIcon,
  UsersIcon,
} from '../../components/icons';
import { useAuth } from '../../context/AuthContext';
import { DESKTOP_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { describeAccess } from '../../utils/access';

// Icône de chaque module : les mêmes que le menu latéral pour les modules qui y figurent.
const RESOURCE_ICONS = {
  bookings: CalendarIcon,
  containers: ContainerIcon,
  imports: UploadIcon,
  clients: UsersIcon,
  vehicles: TruckIcon,
  drivers: IdCardIcon,
  fuel: FuelIcon,
  sales: BanknoteIcon,
  cash: BanknoteIcon,
  expenses: TagIcon,
  users: UserCogIcon,
  audit: ShieldCheckIcon,
  movements: ArrowInIcon,
  accounts: BriefcaseIcon,
  embeddings: SparklesIcon,
};

// Mobile : les premiers modules, le reste à la demande.
const ACCESS_PREVIEW = 4;

/**
 * Accès du rôle : un module par ligne, ses droits en étiquettes. `preview` : seuls les premiers
 * modules s'affichent, « Voir les N autres accès » déplie le reste (et « Voir moins » le replie).
 */
function AccessList({ access, preview = false }) {
  const { t } = useTranslation('profile');
  const listId = useId();
  const [expanded, setExpanded] = useState(false);

  if (access.length === 0) return <p className="text-sm text-slate-500">{t('access.none')}</p>;

  const foldable = preview && access.length > ACCESS_PREVIEW;
  const shown = foldable && !expanded ? access.slice(0, ACCESS_PREVIEW) : access;
  const hidden = access.length - ACCESS_PREVIEW;

  return (
    <>
      <ul id={listId} className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        {shown.map(({ resource, label, actions }) => {
          const Icon = RESOURCE_ICONS[resource] ?? KeyIcon;
          return (
            <li key={resource} className="rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-inset ring-slate-200/70">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 ring-1 ring-inset ring-slate-200">
                  <Icon className="h-4 w-4" />
                </span>
                {label}
              </h3>
              <ul aria-label={t('access.rightsOn', { label })} className="mt-2 flex flex-wrap gap-1.5">
                {actions.map((action) => (
                  <li key={action} className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                    {action}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      {foldable && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {expanded ? t('access.showLess') : t('access.showMore', { count: hidden })}
          <ChevronDownIcon className={`h-4 w-4 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </>
  );
}

export default function MyAccess() {
  const { t } = useTranslation('profile');
  const { permissions } = useAuth();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  // Droits renvoyés par le serveur (/auth/me) : ce écran ne fait que les traduire.
  const access = describeAccess(permissions);

  return (
    <ProfilePage title={t('accessPage.title')} intro={t('accessPage.intro')}>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <p className="mb-4 text-sm text-slate-500">{t('accessHint')}</p>
        <AccessList access={access} preview={!isDesktop} />
      </section>
    </ProfilePage>
  );
}
