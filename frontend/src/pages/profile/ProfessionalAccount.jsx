import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import ProfilePage from '../../components/profile/ProfilePage';
import { CalendarIcon, CheckCircleIcon, AlertIcon, MailIcon, ShieldIcon, UploadIcon } from '../../components/icons';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../utils/date';
import { roleLabel } from '../../utils/access';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';

/** Qui je suis pour le système : rôle, statut, identifiant, délégation. Lecture seule : l'administrateur décide. */
export default function ProfessionalAccount() {
  const { t } = useTranslation('profile');
  const { user } = useAuth();

  if (!user) return null;

  const temporary = Boolean(user.must_change_password);
  // Import de fichiers : réservé à l'administrateur, au superviseur délégué ; sinon non autorisé.
  const importText = user.role === 'admin' ? t('professional.importOwn') : user.can_import ? t('professional.importDelegated') : t('professional.importNone');
  const facts = [
    { key: 'role', Icon: ShieldIcon, label: t('professional.role'), value: roleLabel(user.role), hint: t('professional.roleHint') },
    {
      key: 'status',
      Icon: temporary ? AlertIcon : CheckCircleIcon,
      tone: temporary ? 'text-amber-700 bg-amber-50 ring-amber-200' : 'text-emerald-700 bg-emerald-50 ring-emerald-200',
      label: t('professional.status'),
      value: temporary ? t('professional.statusTemporary') : t('professional.statusActive'),
    },
    {
      key: 'email',
      Icon: MailIcon,
      label: t('professional.email'),
      value: user.email,
      breakAll: true,
      action: (
        <Link
          to="/profil/informations"
          className={`mt-1 inline-flex min-h-6 items-center rounded text-sm font-medium text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-slate-900 hover:decoration-slate-500 ${FOCUS_RING}`}
        >
          {t('professional.editEmail')}
        </Link>
      ),
    },
    { key: 'import', Icon: UploadIcon, label: t('professional.importLabel'), value: importText },
    ...(user.created_at ? [{ key: 'since', Icon: CalendarIcon, label: t('professional.since'), value: formatDate(user.created_at) }] : []),
  ];

  return (
    <ProfilePage title={t('professional.title')} intro={t('professional.intro')}>
      <ul aria-label={t('professional.title')} className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {facts.map(({ key, Icon, tone, label, value, hint, breakAll, action }) => (
          <li key={key} className="flex items-start gap-4 px-5 py-4 sm:px-6">
            <span
              aria-hidden="true"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tone ?? 'bg-slate-100 text-slate-600 ring-slate-200/70'}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-6">
              <span className="text-sm text-slate-500 sm:w-48 sm:shrink-0">{label}</span>
              <span className="min-w-0 flex-1">
                <span className={`text-base font-medium text-slate-900 ${breakAll ? 'break-all' : ''}`}>{value}</span>
                {hint && <span className="mt-0.5 block text-sm text-slate-500">{hint}</span>}
                {action && <span className="block">{action}</span>}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </ProfilePage>
  );
}
