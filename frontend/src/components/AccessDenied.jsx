import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../utils/access';
import { LockIcon } from './icons';

const LINK =
  'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';

export default function AccessDenied() {
  const { t } = useTranslation('common');
  const { user } = useAuth();

  return (
    <section className="mx-auto flex max-w-md flex-col items-center py-12 text-center sm:py-20">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 ring-1 ring-slate-200">
        <LockIcon className="h-7 w-7" />
      </span>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900 text-balance">{t('accessDenied.title')}</h1>
      <p className="mt-2 text-slate-600">{t('accessDenied.role', { role: roleLabel(user?.role) })}</p>
      <p className="mt-1 text-sm text-slate-500">{t('accessDenied.help')}</p>
      <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Link to="/dashboard" className={`${LINK} bg-slate-900 text-white hover:bg-slate-800`}>
          {t('accessDenied.backToDashboard')}
        </Link>
        <Link to="/profil" className={`${LINK} text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100`}>
          {t('accessDenied.viewMyAccess')}
        </Link>
      </div>
    </section>
  );
}
