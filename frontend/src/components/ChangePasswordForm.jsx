import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useChangePassword } from '../hooks/useAccount';
import { matchesServerMessage } from '../i18n/serverMessages';
import { evaluatePassword, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from '../utils/passwordStrength';
import PasswordInput from './PasswordInput';
import PasswordStrength from './PasswordStrength';

/**
 * Changement de mot de passe (écran obligatoire et « Mon profil »). Mêmes règles que le
 * serveur, vérifiées avant l'envoi ; le formulaire est vidé après succès.
 * @param {{ onSuccess?: () => void }} props
 */
export default function ChangePasswordForm({ onSuccess }) {
  const { t } = useTranslation('auth');
  const ids = useId();
  const strengthId = `${ids}-robustesse`;
  const [formError, setFormError] = useState(null);
  const changePassword = useChangePassword();
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  });
  const newPassword = watch('new_password');
  const busy = isSubmitting || changePassword.isPending;

  async function onSubmit({ current_password, new_password }) {
    setFormError(null);
    try {
      await changePassword.mutateAsync({ current_password, new_password });
      reset();
      onSuccess?.();
    } catch (err) {
      // Le serveur répond dans la langue du compte : son refus se reconnaît dans chaque langue.
      if (matchesServerMessage(err?.message, 'auth:serverMessages.wrongCurrentPassword')) {
        setError('current_password', { message: err.message });
        setFocus('current_password');
      } else {
        setFormError(err?.message || t('passwordForm.errors.generic'));
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <PasswordInput
        id={`${ids}-actuel`}
        label={t('passwordForm.current')}
        autoComplete="current-password"
        error={errors.current_password?.message}
        {...register('current_password', { required: t('passwordForm.errors.currentRequired') })}
      />

      <div className="flex flex-col gap-3">
        <PasswordInput
          id={`${ids}-nouveau`}
          label={t('passwordForm.new')}
          autoComplete="new-password"
          hintId={strengthId}
          error={errors.new_password?.message}
          {...register('new_password', {
            required: t('passwordForm.errors.newRequired'),
            validate: (value, values) => {
              const { tooLong } = evaluatePassword(value);
              if (value.length < MIN_PASSWORD_LENGTH) return t('passwordForm.errors.tooShort', { count: MIN_PASSWORD_LENGTH });
              if (tooLong) return t('passwordForm.errors.tooLong', { count: MAX_PASSWORD_BYTES });
              if (value === values.current_password) return t('passwordForm.errors.sameAsCurrent');
              return true;
            },
          })}
        />
        <PasswordStrength id={strengthId} password={newPassword} />
      </div>

      <PasswordInput
        id={`${ids}-confirmation`}
        label={t('passwordForm.confirm')}
        autoComplete="new-password"
        error={errors.confirm_password?.message}
        {...register('confirm_password', {
          required: t('passwordForm.errors.confirmRequired'),
          validate: (value, values) => value === values.new_password || t('passwordForm.errors.mismatch'),
        })}
      />

      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {formError}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="min-h-11 cursor-pointer rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:self-start"
      >
        {busy ? t('passwordForm.submitting') : t('passwordForm.submit')}
      </button>
    </form>
  );
}
