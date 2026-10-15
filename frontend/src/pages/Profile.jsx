import { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import ChangePasswordForm from '../components/ChangePasswordForm';
import { ChevronDownIcon, ShieldIcon } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useUpdateProfile } from '../hooks/useAccount';
import { DESKTOP_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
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

const PASSWORD_HINT = '12 caractères minimum. Le collage et les gestionnaires de mots de passe sont acceptés.';
const ACCESS_HINT = 'Définis par votre rôle. Seul un administrateur peut les modifier.';
// Mobile : les premiers modules, le reste à la demande.
const ACCESS_PREVIEW = 4;

const TABS = [
  { id: 'infos', label: 'Informations' },
  { id: 'mot-de-passe', label: 'Mot de passe' },
  { id: 'acces', label: 'Accès' },
];
const TAB_IDS = TABS.map((tab) => tab.id);

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

/**
 * Accès du rôle : un module par ligne, ses droits en étiquettes. `preview` : seuls les premiers
 * modules s'affichent, « Voir les N autres accès » déplie le reste (et « Voir moins » le replie).
 */
function AccessList({ access, preview = false }) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);

  if (access.length === 0) return <p className="text-sm text-slate-500">Aucun accès pour le moment.</p>;

  const foldable = preview && access.length > ACCESS_PREVIEW;
  const shown = foldable && !expanded ? access.slice(0, ACCESS_PREVIEW) : access;
  const hidden = access.length - ACCESS_PREVIEW;

  return (
    <>
      <ul id={listId} className="grid gap-2 sm:grid-cols-2 sm:gap-3">
        {shown.map(({ resource, label, actions }) => (
          <li key={resource} className="rounded-xl bg-slate-50 px-3.5 py-3 ring-1 ring-inset ring-slate-200/70">
            <h3 className="text-sm font-semibold text-slate-900">{label}</h3>
            <ul aria-label={`Droits sur ${label}`} className="mt-2 flex flex-wrap gap-1.5">
              {actions.map((action) => (
                <li key={action} className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                  {action}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {foldable && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {expanded ? 'Voir moins' : `Voir les ${hidden} autres accès`}
          <ChevronDownIcon className={`h-4 w-4 motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </>
  );
}

/**
 * Onglets du profil sur mobile (motif WAI-ARIA « onglets », activation automatique) :
 * flèches gauche/droite, Début et Fin ; un seul arrêt de tabulation pour la barre.
 */
function ProfileTabs({ ids, tab, onSelect, accessCount }) {
  const tabRefs = useRef([]);

  function handleKeyDown(event) {
    const index = TAB_IDS.indexOf(tab);
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = (moves[event.key] + TABS.length) % TABS.length;
    onSelect(TAB_IDS[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label="Sections du profil" onKeyDown={handleKeyDown} className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
      {TABS.map((item, index) => {
        const selected = item.id === tab;
        return (
          <button
            key={item.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`${ids}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${ids}-panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(item.id)}
            className={`inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${
              selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.id === 'acces' && (
              <>
                <span
                  aria-hidden="true"
                  className={`rounded-full px-1.5 text-xs tabular-nums ${selected ? 'bg-slate-900 text-white' : 'bg-white/80 text-slate-600'}`}
                >
                  {accessCount}
                </span>
                <span className="sr-only">, {plural(accessCount, 'module')}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function Profile() {
  const { user, permissions } = useAuth();
  const access = describeAccess(permissions);
  const ids = useId();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [searchParams, setSearchParams] = useSearchParams();
  // Onglet ouvert porté par l'URL (?section=…) : lien direct, bouton retour ; valeur inconnue → Informations.
  const requested = searchParams.get('section');
  const tab = TAB_IDS.includes(requested) ? requested : TAB_IDS[0];

  function selectTab(id) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id === TAB_IDS[0]) next.delete('section');
        else next.set('section', id);
        return next;
      },
      { replace: true }
    );
  }

  if (!user) return null;

  const identity = (
    <section aria-labelledby={`${ids}-identite`} className={`${CARD} mt-5 flex items-center gap-4 sm:mt-6`}>
      <h2 id={`${ids}-identite`} className="sr-only">
        Identité
      </h2>
      <span
        aria-hidden="true"
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-lg font-semibold tracking-wide text-white shadow-sm sm:h-16 sm:w-16 sm:text-xl"
      >
        {initials(user.full_name)}
      </span>
      <div className="min-w-0">
        <p className="truncate text-lg font-semibold text-slate-900">{user.full_name}</p>
        <p className="truncate text-sm text-slate-600">{user.email}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
            <ShieldIcon className="h-3.5 w-3.5 text-slate-500" />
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
  );

  const header = (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Mon profil</h1>
      <p className="mt-1 text-sm text-slate-500">Vos informations, votre mot de passe et ce que votre rôle vous permet de faire.</p>
    </>
  );

  // Grand écran : tout est visible d'un coup d'œil, sans onglets.
  if (isDesktop) {
    return (
      <div className="mx-auto max-w-5xl">
        {header}
        {identity}
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section aria-labelledby={`${ids}-infos`} className={CARD}>
            <SectionTitle id={`${ids}-infos`}>Informations</SectionTitle>
            <ProfileForm user={user} />
          </section>
          <section aria-labelledby={`${ids}-mdp`} className={CARD}>
            <SectionTitle id={`${ids}-mdp`} hint={PASSWORD_HINT}>
              Mot de passe
            </SectionTitle>
            <ChangePasswordForm />
          </section>
        </div>
        <section aria-labelledby={`${ids}-acces`} className={`${CARD} mt-6`}>
          <SectionTitle id={`${ids}-acces`} hint={ACCESS_HINT}>
            Vos accès
          </SectionTitle>
          <AccessList access={access} />
        </section>
      </div>
    );
  }

  // Mobile et tablette : une section à la fois. Les trois restent montées (masquées), pour
  // qu'une saisie en cours survive à un changement d'onglet.
  const panel = (id, children) => (
    <section
      id={`${ids}-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`${ids}-tab-${id}`}
      hidden={tab !== id}
      tabIndex={0}
      className={`${CARD} mt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400`}
    >
      {children}
    </section>
  );

  return (
    <div className="mx-auto max-w-5xl">
      {header}
      {identity}
      <ProfileTabs ids={ids} tab={tab} onSelect={selectTab} accessCount={access.length} />
      {panel('infos', <ProfileForm user={user} />)}
      {panel(
        'mot-de-passe',
        <>
          <p className="mb-5 text-sm text-slate-500">{PASSWORD_HINT}</p>
          <ChangePasswordForm />
        </>
      )}
      {panel(
        'acces',
        <>
          <p className="mb-4 text-sm text-slate-500">{ACCESS_HINT}</p>
          <AccessList access={access} preview />
        </>
      )}
    </div>
  );
}
