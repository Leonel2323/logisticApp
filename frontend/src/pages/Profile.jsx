import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import ChangePasswordForm from '../components/ChangePasswordForm';
import { useAuth } from '../context/AuthContext';
import { useUpdateProfile } from '../hooks/useAccount';
import { describeAccess, initials, roleLabel } from '../utils/access';

const CARD = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6';
const INPUT =
  'min-h-11 w-full rounded-lg border px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 sm:text-sm';

function SectionTitle({ id, children, hint }) {
  return (
    <div className="mb-5">
      <h2 id={id} className="text-base font-semibold text-slate-900">
        {children}
      </h2>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

function ProfileForm({ user }) {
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
      setFormError(err?.message || 'Le profil n’a pas pu être enregistré. Réessayez.');
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-nom`} className="text-sm font-medium text-slate-700">
          Nom complet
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
              if (!trimmed) return 'Le nom complet est requis.';
              if (trimmed.length < 2) return 'Le nom complet doit contenir au moins 2 caractères.';
              if (trimmed.length > 255) return 'Le nom complet ne doit pas dépasser 255 caractères.';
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

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-email`} className="text-sm font-medium text-slate-700">
          Adresse e-mail
        </label>
        <input
          id={`${ids}-email`}
          type="email"
          value={user.email ?? ''}
          readOnly
          aria-describedby={`${ids}-email-aide`}
          className={`${INPUT} cursor-default border-slate-200 bg-slate-50 text-slate-600 focus-visible:ring-slate-300`}
        />
        <p id={`${ids}-email-aide`} className="text-xs text-slate-500">
          Pour changer d'adresse, contactez un administrateur.
        </p>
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
        {busy ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </form>
  );
}

export default function Profile() {
  const { user, permissions } = useAuth();
  const access = describeAccess(permissions);
  const ids = useId();

  if (!user) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Mon profil</h1>
      <p className="mt-1 text-sm text-slate-500">Vos informations, votre mot de passe et ce que votre rôle vous permet de faire.</p>

      <section aria-labelledby={`${ids}-identite`} className={`${CARD} mt-6 flex flex-col gap-4 sm:flex-row sm:items-center`}>
        <h2 id={`${ids}-identite`} className="sr-only">
          Identité
        </h2>
        <span
          aria-hidden="true"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-xl font-semibold tracking-wide text-white"
        >
          {initials(user.full_name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-slate-900">{user.full_name}</p>
          <p className="truncate text-sm text-slate-600">{user.email}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
              {roleLabel(user.role)}
            </span>
            {user.can_import && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                Import Excel délégué
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby={`${ids}-infos`} className={CARD}>
          <SectionTitle id={`${ids}-infos`}>Informations</SectionTitle>
          <ProfileForm user={user} />
        </section>

        <section aria-labelledby={`${ids}-mdp`} className={CARD}>
          <SectionTitle id={`${ids}-mdp`} hint="12 caractères minimum. Le collage et les gestionnaires de mots de passe sont acceptés.">
            Mot de passe
          </SectionTitle>
          <ChangePasswordForm />
        </section>
      </div>

      <section aria-labelledby={`${ids}-acces`} className={`${CARD} mt-6`}>
        <SectionTitle id={`${ids}-acces`} hint="Définis par votre rôle. Seul un administrateur peut les modifier.">
          Vos accès
        </SectionTitle>
        {access.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun accès pour le moment.</p>
        ) : (
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {access.map(({ resource, label, actions }) => (
              <li key={resource} className="flex flex-col rounded-lg bg-slate-50 px-3 py-2.5">
                <span className="text-sm font-medium text-slate-900">{label}</span>
                <span className="text-sm text-slate-600"> {actions.join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
