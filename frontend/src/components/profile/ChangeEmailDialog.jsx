import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useUpdateProfile } from '../../hooks/useAccount';
import { matchesServerMessage } from '../../i18n/serverMessages';
import { normalizeEmail, validateEmail } from '../../utils/email';
import Modal from '../Modal';
import PasswordInput from '../PasswordInput';

const INPUT =
  'min-h-11 w-full rounded-lg border px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 sm:text-sm';
const PRIMARY =
  'min-h-11 cursor-pointer rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY =
  'min-h-11 cursor-pointer rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Changement de sa propre adresse e-mail. Elle sert d'identifiant de connexion : le mot de passe actuel est
 * redemandé (un poste laissé ouvert ne suffit pas à prendre le compte). Le format est contrôlé ici pour
 * guider la saisie ; le serveur reste juge, et ses refus (mot de passe, adresse déjà prise) s'affichent sous
 * le bon champ. La fenêtre est vidée à chaque ouverture : aucun mot de passe ne survit à sa fermeture.
 */
export default function ChangeEmailDialog({ open, currentEmail, onClose }) {
  const { t } = useTranslation('profile');
  const ids = useId();
  const [formError, setFormError] = useState(null);
  const updateProfile = useUpdateProfile();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { email: '', current_password: '' } });
  const busy = isSubmitting || updateProfile.isPending;
  const messages = {
    required: t('email.errors.required'),
    invalid: t('email.errors.invalid'),
    tooLong: t('email.errors.tooLong'),
  };

  useEffect(() => {
    if (open) {
      reset({ email: '', current_password: '' });
      setFormError(null);
    }
  }, [open, reset]);

  async function onSubmit({ email, current_password }) {
    setFormError(null);
    try {
      await updateProfile.mutateAsync({ email: normalizeEmail(email), current_password });
      reset({ email: '', current_password: '' });
      onClose();
    } catch (err) {
      // Le serveur répond dans la langue du compte : ses refus se reconnaissent dans chaque langue.
      if (matchesServerMessage(err?.message, 'auth:serverMessages.wrongCurrentPassword')) {
        setError('current_password', { message: err.message });
        setFocus('current_password');
      } else if (matchesServerMessage(err?.message, 'profile:email.serverMessages.taken') || matchesServerMessage(err?.message, 'profile:email.serverMessages.invalid')) {
        setError('email', { message: err.message });
        setFocus('email');
      } else {
        setFormError(err?.message || t('email.generic'));
      }
    }
  }

  const emailError = errors.email?.message;

  return (
    <Modal open={open} title={t('email.dialogTitle')} description={t('email.dialogIntro')} onClose={onClose} busy={busy}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-email`} className="text-sm font-medium text-slate-700">
            {t('email.newLabel')}
          </label>
          <input
            id={`${ids}-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? `${ids}-email-erreur` : undefined}
            className={`${INPUT} ${emailError ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400'}`}
            {...register('email', {
              validate: (value) => {
                const result = validateEmail(value, { required: true, messages });
                if (result !== true) return result;
                return normalizeEmail(value) === normalizeEmail(currentEmail) ? t('email.same') : true;
              },
            })}
          />
          {emailError && (
            <p id={`${ids}-email-erreur`} role="alert" className="text-sm text-red-700">
              {emailError}
            </p>
          )}
        </div>

        <PasswordInput
          id={`${ids}-mot-de-passe`}
          label={t('email.passwordLabel')}
          autoComplete="current-password"
          error={errors.current_password?.message}
          {...register('current_password', { required: t('email.passwordRequired') })}
        />

        {formError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
            {formError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            {t('email.cancel')}
          </button>
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? t('email.saving') : t('email.submit')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
