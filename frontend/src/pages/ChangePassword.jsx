import { useNavigate } from 'react-router-dom';
import ChangePasswordForm from '../components/ChangePasswordForm';
import { ShieldIcon } from '../components/icons';
import { useAuth } from '../context/AuthContext';

/**
 * Écran obligatoire après un mot de passe temporaire (création ou réinitialisation du
 * compte par un admin) : aucune autre page n'est accessible avant le changement.
 */
export default function ChangePassword() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <ShieldIcon className="h-6 w-6" />
          </span>
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900 text-balance">Choisissez votre mot de passe</h1>
          <p className="mt-2 text-sm text-slate-600">
            Votre compte utilise un mot de passe temporaire fourni par un administrateur. Remplacez-le par un mot de
            passe personnel pour continuer.
          </p>
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200">
            Compte : <span className="font-medium">{user?.email}</span>
          </p>

          <div className="mt-6">
            <ChangePasswordForm onSuccess={() => navigate('/dashboard', { replace: true })} />
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-slate-600">
          Pas maintenant ?{' '}
          <button
            type="button"
            onClick={logout}
            className="inline-flex min-h-11 cursor-pointer items-center rounded px-1 font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            Se déconnecter
          </button>
        </p>
      </div>
    </main>
  );
}
