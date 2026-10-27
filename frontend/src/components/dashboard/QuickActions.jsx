import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useHereAsReturn } from '../../hooks/useReturnTo';
import { AlertIcon, ArrowInIcon, ArrowOutIcon, ContainerIcon, DocumentIcon, PlusIcon, UserPlusIcon } from '../icons';
import Panel, { FOCUS_RING } from './Panel';

// Créations (formulaires existants, retour ici après annulation) puis consultations. Un raccourci
// n'apparaît que si le compte a le droit correspondant ; le serveur reste juge.
const ACTIONS = [
  { key: 'newBooking', to: '/bookings/new', permission: 'bookings:create', icon: DocumentIcon, create: true },
  { key: 'newContainer', to: '/containers/new', permission: 'containers:create', icon: ContainerIcon, create: true },
  { key: 'newClient', to: '/clients/new', permission: 'clients:create', icon: UserPlusIcon, create: true },
  { key: 'lateBookings', to: '/bookings?status=retard', permission: 'bookings:read', icon: AlertIcon },
  { key: 'onYard', to: '/containers?movement=IN', permission: 'containers:read', icon: ArrowInIcon },
  { key: 'exited', to: '/containers?movement=OUT', permission: 'containers:read', icon: ArrowOutIcon },
];

/** Accès rapides aux actions fréquentes autorisées. */
export default function QuickActions() {
  const { t } = useTranslation('dashboard');
  const { can } = useAuth();
  const formState = { returnTo: useHereAsReturn() };
  const actions = ACTIONS.filter((action) => can(action.permission));
  if (actions.length === 0) return null;

  return (
    <Panel title={t('actions.title')}>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1 2xl:grid-cols-2">
        {actions.map(({ key, to, icon: Icon, create }) => (
          <li key={key}>
            <Link
              to={to}
              state={create ? formState : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 transition hover:border-slate-300 hover:bg-slate-50 ${FOCUS_RING}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-700" aria-hidden="true">
                {create ? <PlusIcon className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              {t(`actions.${key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
