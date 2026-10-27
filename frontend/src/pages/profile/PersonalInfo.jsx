import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import ChangeEmailDialog from '../../components/profile/ChangeEmailDialog';
import ProfilePage from '../../components/profile/ProfilePage';
import LanguageSelector from '../../components/LanguageSelector';
import { MailIcon, PencilIcon } from '../../components/icons';
import { useAuth } from '../../context/AuthContext';
import { useUpdateProfile } from '../../hooks/useAccount';

const CARD = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6';
const INPUT =
  'min-h-11 w-full rounded-lg border px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 sm:text-sm';

function SectionTitle({ id, children }) {
  return (
    <h2 id={id} className="mb-5 text-base font-semibold text-slate-900">
      {children}
    </h2>
  );
}

function NameForm({ user }) {
  const { t } = useTranslation('profile');
  const ids = useId();
  const [formError, setFormError] = useState(null);
  const updateProfile = useUpdateProfile();
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { full_name: user.full_name ?? '' } });

  // Après enregistrement, la valeur de référence devient le nouveau nom.
  useEffect(() => {
    reset({ full_name: user.full_name ?? '' });
  }, [user.full_name, reset]);

  const unchanged = (watch('full_name') ?? '').trim() === (user.full_name ?? '');
  const busy = isSubmitting || updateProfile.isPending;
  const nameError = errors.full_name?.message;

  async function onSubmit({ full_name }) {
    setFormError(null);
    try {
      await updateProfile.mutateAsync({ full_name: full_name.trim() });
    } catch (err) {
      setFormError(err?.message || t('form.errors.generic'));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-nom`} className="text-sm font-medium text-slate-700">
          {t('form.fullName')}
        </label>
        <input
          id={`${ids}-nom`}
          autoComplete="name"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${ids}-nom-erreur` : undefined}
          className={`${INPUT} ${nameError ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400'}`}
          {...register('full_name', {
            validate: (value) => {
              const trimmed = value.trim();
              if (!trimmed) return t('form.errors.required');
              if (trimmed.length < 2) return t('form.errors.tooShort', { count: 2 });
              if (trimmed.length > 255) return t('form.errors.tooLong', { count: 255 });
              return true;
            },
          })}
        />
        {nameError && (
          <p id={`${ids}-nom-erreur`} role="alert" className="text-sm text-red-700">
            {nameError}
          </p>
        )}
      </div>

      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {formError}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || unchanged}
        className="min-h-11 cursor-pointer rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:self-start"
      >
        {busy ? t('form.saving') : t('form.save')}
      </button>
    </form>
  );
}

export default function PersonalInfo() {
  const { t } = useTranslation('profile');
  const { user } = useAuth();
  const ids = useId();
  const [emailOpen, setEmailOpen] = useState(false);

  if (!user) return null;

  return (
    <ProfilePage title={t('personal.title')} intro={t('personal.intro')}>
      <div className="flex flex-col gap-6">
        <section aria-labelledby={`${ids}-nom`} className={CARD}>
          <SectionTitle id={`${ids}-nom`}>{t('personal.nameSection')}</SectionTitle>
          <NameForm user={user} />
        </section>

        <section aria-labelledby={`${ids}-email`} className={CARD}>
          <SectionTitle id={`${ids}-email`}>{t('personal.emailSection')}</SectionTitle>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200/70">
                <MailIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="break-all text-base font-medium text-slate-900">{user.email}</p>
                <p className="text-sm text-slate-500">{t('email.hint')}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <PencilIcon className="h-4 w-4" />
              {t('email.change')}
            </button>
          </div>
        </section>

        <section aria-label={t('personal.languageSection')} className={CARD}>
          <LanguageSelector />
        </section>
      </div>
      <ChangeEmailDialog open={emailOpen} currentEmail={user.email} onClose={() => setEmailOpen(false)} />
    </ProfilePage>
  );
}
