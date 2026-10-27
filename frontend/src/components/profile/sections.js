import { BellIcon, BriefcaseIcon, DownloadIcon, KeyIcon, ShieldCheckIcon, UserIcon } from '../icons';

// Les rubriques du profil : chacune a sa page. Les libellés (profile:menu.<clé>) et les icônes vivent ici,
// partagés par le hub et le menu des rubriques, et nulle part ailleurs : le menu latéral n'en répète aucune.
export const PROFILE_SECTIONS = [
  { key: 'personal', to: '/profil/informations', Icon: UserIcon },
  { key: 'security', to: '/profil/securite', Icon: ShieldCheckIcon },
  { key: 'notifications', to: '/notifications', Icon: BellIcon },
  { key: 'account', to: '/profil/compte', Icon: BriefcaseIcon },
  { key: 'downloads', to: '/profil/telechargements', Icon: DownloadIcon },
  { key: 'access', to: '/profil/acces', Icon: KeyIcon },
];

// Dernière rubrique ouverte depuis le hub (onglet en cours) : au retour, quel que soit le chemin (fil
// d'Ariane, bouton Précédent du navigateur, menu), le focus revient sur sa ligne.
const KEY = 'sobro:profile-last-section';

export function rememberSection(to) {
  try {
    window.sessionStorage.setItem(KEY, to);
  } catch {
    // Stockage refusé : le hub s'ouvre sans reprise du focus.
  }
}

/** Rubrique mémorisée (null s'il n'y en a pas). */
export function rememberedSection() {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Oublie la rubrique mémorisée, une fois le focus rendu : il ne l'est qu'une fois. */
export function forgetSection() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Stockage refusé : rien à oublier.
  }
}
