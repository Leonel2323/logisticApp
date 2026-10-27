import { Component } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon } from './icons';

// Écran de repli : composant fonction pour suivre la langue (la classe ne peut pas s'abonner).
function Fallback({ onRetry }) {
  const { t } = useTranslation('common');
  return (
    <section role="alert" className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
        <AlertIcon className="h-6 w-6" />
      </span>
      <h2 className="mt-5 text-lg font-semibold text-slate-900">{t('errorBoundary.title')}</h2>
      <p className="mt-1.5 text-sm text-slate-600">{t('errorBoundary.text')}</p>
      <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 cursor-pointer rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
        >
          {t('errorBoundary.retry')}
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 cursor-pointer rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {t('errorBoundary.reload')}
        </button>
      </div>
    </section>
  );
}

/**
 * Isole une erreur de rendu : la page concernée affiche un message, le reste de
 * l'application (menu, navigation) continue de fonctionner. `resetKey` (ex. l'adresse
 * de la page) remet le composant à zéro quand il change.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
    this.retry = this.retry.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) return { error: null, resetKey: props.resetKey };
    return null;
  }

  componentDidCatch(error, info) {
    // Détail pour le développeur ; l'utilisateur ne voit qu'un message clair.
    console.error('[ErrorBoundary]', error, info?.componentStack);
  }

  retry() {
    this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <Fallback onRetry={this.retry} />;
  }
}
