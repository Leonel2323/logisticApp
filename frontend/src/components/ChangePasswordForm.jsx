import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useChangePassword } from '../hooks/useAccount';
import { evaluatePassword, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from '../utils/passwordStrength';
import PasswordInput from './PasswordInput';
import PasswordStrength from './PasswordStrength';

const WRONG_CURRENT = 'Le mot de passe actuel est incorrect.';

/**
 * Changement de mot de passe (écran obligatoire et « Mon profil »). Mêmes règles que le
 * serveur, vérifiées avant l'envoi ; le formulaire est vidé après succès.
 * @param {{ onSuccess?: () => void }} props
 */
export default function ChangePasswordForm({ onSuccess }) {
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
      if (err?.message === WRONG_CURRENT) {
        setError('current_password', { message: WRONG_CURRENT });
        setFocus('current_password');
      } else {
        setFormError(err?.message || 'Le mot de passe n’a pas pu être modifié. Réessayez.');
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <PasswordInput
        id={`${ids}-actuel`}
        label="Mot de passe actuel"
        autoComplete="current-password"
        error={errors.current_password?.message}
        {...register('current_password', { required: 'Le mot de passe actuel est requis.' })}
      />

      <div className="flex flex-col gap-3">
        <PasswordInput
          id={`${ids}-nouveau`}
          label="Nouveau mot de passe"
          autoComplete="new-password"
          hintId={strengthId}
          error={errors.new_password?.message}
          {...register('new_password', {
            required: 'Le nouveau mot de passe est requis.',
            validate: (value, values) => {
              const { tooLong } = evaluatePassword(value);
              if (value.length < MIN_PASSWORD_LENGTH) {
                return `Le nouveau mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;
              }
              if (tooLong) return `Le nouveau mot de passe ne doit pas dépasser ${MAX_PASSWORD_BYTES} octets.`;
              if (value === values.current_password) return "Le nouveau mot de passe doit être différent de l'actuel.";
              return true;
            },
          })}
        />
        <PasswordStrength id={strengthId} password={newPassword} />
      </div>

      <PasswordInput
        id={`${ids}-confirmation`}
        label="Confirmer le nouveau mot de passe"
        autoComplete="new-password"
        error={errors.confirm_password?.message}
        {...register('confirm_password', {
          required: 'Confirmez le nouveau mot de passe.',
          validate: (value, values) => value === values.new_password || 'Les deux mots de passe ne correspondent pas.',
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
        {busy ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
      </button>
    </form>
  );
}
