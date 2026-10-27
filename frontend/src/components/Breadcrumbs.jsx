import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, HomeIcon } from './icons';
import { dashboardHref } from '../utils/dashboardReturn';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
const LINK = `inline-flex min-h-6 items-center gap-1.5 rounded text-slate-500 transition-colors hover:text-slate-900 hover:underline ${FOCUS_RING}`;

function Separator() {
  return <ChevronRightIcon className="h-3.5 w-3.5 text-slate-400" />;
}

/**
 * Fil d'Ariane commun à toutes les pages internes : il commence toujours par le tableau de bord (avec la
 * période qu'on y avait choisie), puis les pages données ; la dernière est la page courante.
 *
 * @param {Object} props
 * @param {{ label: import('react').ReactNode, to?: string, state?: Object, className?: string }[]} props.items -
 *   `state` : état transmis à la page (ex. l'origine d'une fiche) ; `className` : style du texte de la page courante.
 */
export default function Breadcrumbs({ items }) {
  const { t } = useTranslation('nav');

  return (
    <nav aria-label={t('breadcrumb')} className="text-sm">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <li className="flex items-center">
          {/* Cible d'au moins 24 × 24 px, même réduite à l'icône sur téléphone. */}
          <Link to={dashboardHref()} className={`${LINK} min-w-6 justify-center`}>
            <HomeIcon className="h-4 w-4" />
            {/* Sur téléphone, la maison seule ; le nom reste lu par les lecteurs d'écran. */}
            <span className="sr-only sm:not-sr-only">{t('links.dashboard')}</span>
          </Link>
        </li>
        {items.map((item, index) => (
          <li key={`${index}-${typeof item.label === 'string' ? item.label : index}`} className="flex min-w-0 items-center gap-x-1.5">
            <Separator />
            {item.to ? (
              <Link to={item.to} state={item.state} className={`${LINK} break-words`}>
                {item.label}
              </Link>
            ) : (
              <span className={`min-w-0 text-slate-700 ${item.className ?? 'break-words'}`} aria-current="page">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
