import { useTranslation } from 'react-i18next';
import ChangePasswordForm from '../../components/ChangePasswordForm';
import ProfilePage from '../../components/profile/ProfilePage';

export default function Security() {
  const { t } = useTranslation('profile');

  return (
    <ProfilePage title={t('security.title')} intro={t('security.intro')}>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <p className="mb-5 text-sm text-slate-500">{t('passwordHint')}</p>
        <ChangePasswordForm />
      </section>
    </ProfilePage>
  );
}
