import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useCreateUser, useResetUserPassword, useUpdateUser } from '../hooks/useUsers';
import { EMAIL_MESSAGES, normalizeEmail, validateEmail } from '../utils/email';
import { generateTemporaryPassword } from '../utils/passwordGenerator';
import { evaluatePassword, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from '../utils/passwordStrength';
import CopyButton from './CopyButton';
import Modal from './Modal';
import RoleRadioGroup from './RoleRadioGroup';
import TemporaryPasswordField from './TemporaryPasswordField';

const EMAIL_TAKEN = 'Cet email est déjà utilisé.';
const INPUT =
  'min-h-11 w-full rounded-lg border px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 sm:text-sm';
const PRIMARY =
  'min-h-11 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY =
  'min-h-11 rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60';

// Refus du serveur qui concerne l'adresse : affiché sous le champ, pas en bandeau.
const isEmailRefusal = (message) => message === EMAIL_TAKEN || message === EMAIL_MESSAGES.invalid;

function validateTemporaryPassword(value) {
  const { tooLong } = evaluatePassword(value);
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Le mot de passe temporaire doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  }
  if (tooLong) return `Le mot de passe temporaire ne doit pas dépasser ${MAX_PASSWORD_BYTES} octets.`;
  return true;
}

function validateName(value) {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return 'Le nom complet est requis.';
  if (trimmed.length < 2) return 'Le nom complet doit contenir au moins 2 caractères.';
  if (trimmed.length > 255) return 'Le nom complet ne doit pas dépasser 255 caractères.';
  return true;
}

function TextField({ id, label, error, inputProps, ...rest }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-erreur` : undefined}
        className={`${INPUT} ${error ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400'}`}
        {...rest}
        {...inputProps}
      />
      {error && (
        <p id={`${id}-erreur`} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function DelegationCheckbox({ id, inputProps }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-emerald-50/60 p-3 ring-1 ring-emerald-200">
      <input id={id} type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700" {...inputProps} />
      <span className="flex flex-col">
        <span className="text-sm font-medium text-slate-900">Autoriser l’import Excel</span>
        <span className="text-xs text-slate-600">Délégation propre à ce superviseur ; retirée s’il change de rôle.</span>
      </span>
    </label>
  );
}

function FormError({ message }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
      {message}
    </p>
  );
}

/** Écran affiché une seule fois : identifiants à transmettre au titulaire du compte. */
function Credentials({ user, password, onDone }) {
  const ids = useId();
  const fieldId = `${ids}-mdp`;
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Compte</dt>
          <dd className="text-sm text-slate-900">
            {user.full_name} — {user.email}
          </dd>
        </div>
        <div>
          <dt>
            <label htmlFor={fieldId} className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Mot de passe temporaire
            </label>
          </dt>
          <dd>
            <input
              id={fieldId}
              readOnly
              value={password}
              onFocus={(event) => event.target.select()}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-base tracking-wide text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </dd>
        </div>
      </dl>
      <p className="text-sm text-slate-600">
        Transmettez-le par un canal sûr. Il ne sera plus affiché après fermeture ; en cas d’oubli, réinitialisez-le.
      </p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-start sm:justify-end">
        <CopyButton text={password} label="Copier le mot de passe" selectTargetId={fieldId} />
        <button type="button" onClick={onDone} className={PRIMARY}>
          Terminer
        </button>
      </div>
    </div>
  );
}

const EMPTY_CREATE = { full_name: '', email: '', role: '', can_import: false, temporary_password: '' };

/** Création d'un compte (admin), puis affichage des identifiants à transmettre. */
export function CreateUserDialog({ open, onClose }) {
  const ids = useId();
  const nameRef = useRef(null);
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);
  const createUser = useCreateUser();
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: EMPTY_CREATE });

  useEffect(() => {
    if (open) {
      reset(EMPTY_CREATE);
      setFormError(null);
      setCreated(null);
    }
  }, [open, reset]);

  const role = watch('role');
  const busy = isSubmitting || createUser.isPending;
  const { ref: nameFieldRef, ...nameField } = register('full_name', { validate: validateName });

  async function onSubmit(values) {
    setFormError(null);
    const payload = {
      full_name: values.full_name.trim(),
      email: normalizeEmail(values.email),
      role: values.role,
      can_import: values.role === 'supervisor' && values.can_import === true,
      temporary_password: values.temporary_password,
    };
    try {
      const user = await createUser.mutateAsync(payload);
      setCreated({ user: { ...user, email: user.email ?? payload.email }, password: payload.temporary_password });
    } catch (err) {
      if (isEmailRefusal(err?.message)) {
        setError('email', { message: err.message });
        setFocus('email');
      } else {
        setFormError(err?.message || 'Le compte n’a pas pu être créé. Réessayez.');
      }
    }
  }

  if (created) {
    // Nouvelle clé : la modale se remonte et place le focus sur les identifiants
    // (le bouton de validation, qui l'avait, n'existe plus).
    return (
      <Modal
        key="identifiants"
        open={open}
        title="Compte créé"
        description={`${created.user.full_name} devra changer ce mot de passe à sa première connexion.`}
        onClose={onClose}
      >
        <Credentials user={created.user} password={created.password} onDone={onClose} />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title="Nouveau compte"
      description="Le titulaire recevra un mot de passe temporaire, à changer à sa première connexion."
      onClose={onClose}
      busy={busy}
      initialFocusRef={nameRef}
      size="lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <TextField
          id={`${ids}-nom`}
          label="Nom complet"
          autoComplete="off"
          error={errors.full_name?.message}
          inputProps={{
            ...nameField,
            ref: (element) => {
              nameFieldRef(element);
              nameRef.current = element;
            },
          }}
        />
        <TextField
          id={`${ids}-email`}
          label="Adresse e-mail"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email?.message}
          inputProps={register('email', { validate: (value) => validateEmail(value, { required: true }) })}
        />
        <RoleRadioGroup value={role} error={errors.role?.message} {...register('role', { required: 'Choisissez un rôle.' })} />
        {role === 'supervisor' && <DelegationCheckbox id={`${ids}-import`} inputProps={register('can_import')} />}
        <TemporaryPasswordField
          value={watch('temporary_password')}
          error={errors.temporary_password?.message}
          onGenerate={() =>
            setValue('temporary_password', generateTemporaryPassword(), { shouldValidate: Boolean(errors.temporary_password) })
          }
          {...register('temporary_password', { validate: validateTemporaryPassword })}
        />
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? 'Création…' : 'Créer le compte'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Modification d'un compte (admin) : nom, adresse e-mail, rôle, délégation. Seuls les champs modifiés sont envoyés. */
export function EditUserDialog({ open, user, isSelf, onClose }) {
  const ids = useId();
  const [formError, setFormError] = useState(null);
  const updateUser = useUpdateUser();
  const initial = { full_name: user?.full_name ?? '', email: user?.email ?? '', role: user?.role ?? '', can_import: Boolean(user?.can_import) };
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: initial });

  useEffect(() => {
    if (open && user) {
      reset({ full_name: user.full_name ?? '', email: user.email ?? '', role: user.role, can_import: Boolean(user.can_import) });
      setFormError(null);
    }
  }, [open, user, reset]);

  if (!user) return null;

  const values = watch();
  const changes = {};
  if ((values.full_name ?? '').trim() !== user.full_name) changes.full_name = (values.full_name ?? '').trim();
  if (normalizeEmail(values.email) !== normalizeEmail(user.email)) changes.email = normalizeEmail(values.email);
  if (values.role && values.role !== user.role) changes.role = values.role;
  // La délégation n'existe que pour un supervisor : un changement de rôle la retire.
  const nextCanImport = values.role === 'supervisor' && values.can_import === true;
  if (nextCanImport !== Boolean(user.can_import)) changes.can_import = nextCanImport;
  const busy = isSubmitting || updateUser.isPending;

  async function onSubmit() {
    setFormError(null);
    try {
      await updateUser.mutateAsync({ id: user.id, data: changes, successMessage: `Compte de ${user.full_name} mis à jour.` });
      onClose();
    } catch (err) {
      if (isEmailRefusal(err?.message)) {
        setError('email', { message: err.message });
        setFocus('email');
        return;
      }
      setFormError(err?.message || 'Le compte n’a pas pu être modifié. Réessayez.');
    }
  }

  return (
    <Modal open={open} title="Modifier le compte" description={user.email} onClose={onClose} busy={busy} size="lg">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <TextField
          id={`${ids}-nom`}
          label="Nom complet"
          autoComplete="off"
          error={errors.full_name?.message}
          inputProps={register('full_name', { validate: validateName })}
        />
        <TextField
          id={`${ids}-email`}
          label="Adresse e-mail"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email?.message}
          inputProps={register('email', { validate: (value) => validateEmail(value, { required: true }) })}
        />
        <RoleRadioGroup
          value={values.role}
          disabled={isSelf}
          hint={isSelf ? 'Vous ne pouvez pas modifier votre propre rôle.' : undefined}
          {...register('role')}
        />
        {values.role === 'supervisor' && <DelegationCheckbox id={`${ids}-import`} inputProps={register('can_import')} />}
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={busy || Object.keys(changes).length === 0} className={PRIMARY}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Réinitialisation (admin) : mot de passe temporaire pré-généré, affiché une fois à transmettre. */
export function ResetPasswordDialog({ open, user, onClose }) {
  const [formError, setFormError] = useState(null);
  const [done, setDone] = useState(null);
  const resetPassword = useResetUserPassword();
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: { temporary_password: '' } });

  useEffect(() => {
    if (open) {
      reset({ temporary_password: generateTemporaryPassword() });
      setFormError(null);
      setDone(null);
    }
  }, [open, reset]);

  if (!user) return null;
  const busy = isSubmitting || resetPassword.isPending;

  async function onSubmit({ temporary_password }) {
    setFormError(null);
    try {
      await resetPassword.mutateAsync({ id: user.id, temporaryPassword: temporary_password });
      setDone(temporary_password);
    } catch (err) {
      setFormError(err?.message || 'Le mot de passe n’a pas pu être réinitialisé. Réessayez.');
    }
  }

  if (done) {
    return (
      <Modal
        key="identifiants"
        open={open}
        title="Mot de passe réinitialisé"
        description={`${user.full_name} devra le changer à sa prochaine connexion.`}
        onClose={onClose}
      >
        <Credentials user={user} password={done} onDone={onClose} />
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title="Réinitialiser le mot de passe"
      description={`Un mot de passe temporaire remplacera celui de ${user.full_name}, qui devra le changer à sa prochaine connexion.`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <TemporaryPasswordField
          value={watch('temporary_password')}
          error={errors.temporary_password?.message}
          onGenerate={() => setValue('temporary_password', generateTemporaryPassword(), { shouldValidate: true })}
          {...register('temporary_password', { validate: validateTemporaryPassword })}
        />
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>
            Annuler
          </button>
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? 'Réinitialisation…' : 'Réinitialiser'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
