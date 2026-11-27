import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import LanguageSwitch from '../components/LanguageSwitch';
import PasswordInput from '../components/PasswordInput';
import { useAuth } from '../context/AuthContext';
import loginBackground from '../assets/login-port.jpg';

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function Login() {
  const { t } = useTranslation('auth');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login, isAuthenticated, sessionNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Page demandée avant la redirection vers la connexion (PrivateRoute).
  const from = location.state?.from || '/dashboard';

  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  const validate = () => {
    const errors = {};
    if (!isValidEmail(email)) {
      errors.email = t('login.errors.invalidEmail');
    }
    if (!password) {
      errors.password = t('login.errors.passwordRequired');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!validate()) {
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      if (!err.response) {
        setError(t('login.errors.unreachable'));
      } else {
        // Le serveur répond dans la langue du navigateur (en-tête Accept-Language) avant la connexion.
        setError(err.response.data?.error || t('login.errors.wrongCredentials'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-slate-900 px-4 py-10">
      {/* Photo du port : décorative (alt vide), couverte d'un voile sombre pour détacher la carte. */}
      <img
        src={loginBackground}
        alt=""
        aria-hidden="true"
        data-testid="login-background"
        decoding="async"
        className="absolute inset-0 -z-20 h-full w-full object-cover"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-b from-slate-900/50 via-slate-900/30 to-slate-900/60" />
      {/* Carte légèrement transparente : blanc à 85 % et flou d'arrière-plan, contraste du texte conservé. */}
      <div className="w-full max-w-sm rounded-2xl bg-white/85 p-8 shadow-xl ring-1 ring-white/40 backdrop-blur-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-lg font-bold text-white">
            F
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{t('appName', { ns: 'common' })}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('login.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {sessionNotice && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
              {t(sessionNotice)}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium text-slate-700">
              {t('login.email')}
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t('login.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? 'email-erreur' : undefined}
              className={`min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:text-sm ${
                fieldErrors.email ? 'border-red-400' : 'border-slate-300 hover:border-slate-400'
              }`}
            />
            {fieldErrors.email && (
              <p id="email-erreur" className="text-sm text-red-700">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <PasswordInput
            id="password"
            label={t('login.password')}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />

          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full cursor-pointer rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? t('login.submitting') : t('login.submit')}
          </button>
        </form>
        <div className="mt-6 flex justify-center">
          <LanguageSwitch />
        </div>
      </div>
    </main>
  );
}
