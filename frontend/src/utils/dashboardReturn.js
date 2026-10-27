// Retour au tableau de bord : on y revient avec la période qu'on y avait choisie (onglet en cours
// seulement). Seuls les paramètres de période sont gardés : rien d'autre de l'adresse n'est réécrit.

const KEY = 'sobro:dashboard-search';
const PERIOD_PARAMS = ['periode', 'du', 'au'];

/** Mémorise la période affichée par le tableau de bord (`location.search`). */
export function rememberDashboardSearch(search) {
  const source = new URLSearchParams(search);
  const kept = new URLSearchParams();
  PERIOD_PARAMS.forEach((key) => {
    if (source.has(key)) kept.set(key, source.get(key).slice(0, 20));
  });
  try {
    window.sessionStorage.setItem(KEY, kept.toString());
  } catch {
    // Stockage refusé (navigation privée, réglages) : retour sur la période par défaut.
  }
}

/** Adresse du tableau de bord, avec la dernière période choisie dans cet onglet. */
export function dashboardHref() {
  let search = '';
  try {
    search = window.sessionStorage.getItem(KEY) ?? '';
  } catch {
    search = '';
  }
  return search ? `/dashboard?${search}` : '/dashboard';
}
