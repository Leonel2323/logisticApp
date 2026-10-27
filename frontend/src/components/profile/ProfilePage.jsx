import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import Breadcrumbs from '../Breadcrumbs';
import { PROFILE_SECTIONS } from './sections';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';

/** Menu des rubriques (grand écran) : passer de l'une à l'autre sans repasser par le hub. */
function SectionsNav() {
  const { t } = useTranslation('profile');
  return (
    <nav aria-label={t('sectionsNav')} className="hidden lg:sticky lg:top-8 lg:block lg:self-start">
      <ul className="space-y-0.5">
        {PROFILE_SECTIONS.map(({ key, to, Icon }) => (
          <li key={key}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                `group flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ${FOCUS_RING} ${
                  isActive ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-4.5 w-4.5 ${isActive ? 'text-slate-900' : 'text-slate-400 group-hover:text-slate-600'}`} />
                  <span className="min-w-0 py-2 leading-snug">{t(`menu.${key}.title`)}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Cadre commun des pages du profil : fil d'Ariane « Tableau de bord / Mon profil / Page », titre,
 * introduction et, sur grand écran, le menu des rubriques à gauche. Chaque page du profil a sa propre
 * adresse (lien direct, bouton retour) ; le fil d'Ariane ramène au hub.
 *
 * @param {Object} props
 * @param {string} props.title
 * @param {string} [props.intro]
 * @param {'3xl'|'7xl'} [props.width='3xl'] - 7xl pour une page à tableau (Mes téléchargements)
 * @param {import('react').ReactNode} [props.actions] - à droite du titre
 */
export default function ProfilePage({ title, intro, width = '3xl', actions, children }) {
  const { t } = useTranslation('profile');

  return (
    <div className={`mx-auto ${width === '7xl' ? 'max-w-7xl' : 'max-w-5xl'}`}>
      <Breadcrumbs items={[{ label: t('breadcrumb.profile'), to: '/profil' }, { label: title }]} />
      <div className="mt-3 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <SectionsNav />
        <div className={`min-w-0 ${width === '7xl' ? '' : 'max-w-3xl'}`}>
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
              {intro && <p className="mt-1 max-w-2xl text-sm text-pretty text-slate-500">{intro}</p>}
            </div>
            {actions}
          </header>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
