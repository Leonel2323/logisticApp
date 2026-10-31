import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Navigation des formulaires (règle commune, CLAUDE.md) :
 * - création réussie → page propriétaire de ce qui a été créé ;
 * - modification réussie → fiche de l'élément ;
 * - annulation / abandon → page déclencheur, telle qu'on l'a quittée ;
 * - reprise (`resume: true` à côté de `returnTo`) : le formulaire complète une opération en cours
 *   (ex. le client depuis l'émission d'une facture) ; enregistré, il revient au déclencheur, qui la
 *   reprend (son état dit quoi rouvrir, ex. `resumeIssue`).
 *
 * La page déclencheur est transmise dans l'état de navigation (jamais dans
 * l'URL) : `navigate(cible, { state: { returnTo: useHereAsReturn() } })`.
 */

/** Chemin interne sûr : « /… » mais pas « //hôte » (adresse externe). */
export function isInternalPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

/**
 * Chaque page d'origine garde la sienne : des allers-retours répétés entre fiches
 * empileraient sans fin les états de navigation. Au-delà de cette profondeur, les
 * origines les plus anciennes sont oubliées (la page retombe alors sur sa liste).
 */
const MAX_ORIGIN_DEPTH = 6;

function boundOrigin(state, depth = 0) {
  if (!state || typeof state !== 'object') return null;
  if (depth >= MAX_ORIGIN_DEPTH) return null;
  const bounded = { ...state };
  if ('fromState' in bounded) bounded.fromState = boundOrigin(bounded.fromState, depth + 1);
  if (bounded.returnTo && typeof bounded.returnTo === 'object') {
    bounded.returnTo = { ...bounded.returnTo, state: boundOrigin(bounded.returnTo.state, depth + 1) };
  }
  return bounded;
}

/** La page courante comme destination de retour (adresse + son propre état). */
export function useHereAsReturn() {
  const location = useLocation();
  return useMemo(
    () => ({ to: `${location.pathname}${location.search}`, state: boundOrigin(location.state) }),
    [location.pathname, location.search, location.state]
  );
}

/**
 * État à joindre à un lien vers une fiche : la fiche saura revenir ici, filtres et
 * état compris (`useOrigin`). Ex. `<Link to="/clients/4" state={useFromHere()} />`.
 */
export function useFromHere() {
  const location = useLocation();
  return useMemo(
    () => ({ from: `${location.pathname}${location.search}`, fromState: boundOrigin(location.state) }),
    [location.pathname, location.search, location.state]
  );
}

const DETAIL_LABELS = {
  bookings: 'Retour au booking',
  containers: 'Retour au conteneur',
  clients: 'Retour au client',
  vehicles: 'Retour au véhicule',
  drivers: 'Retour au chauffeur',
};

const PAGE_LABELS = {
  '/bookings': 'Retour aux bookings',
  '/containers': 'Retour aux conteneurs',
  '/clients': 'Retour aux clients',
  '/vehicles': 'Retour aux véhicules',
  '/drivers': 'Retour aux chauffeurs',
  '/notifications': 'Retour aux notifications',
  '/import': 'Retour à l’import',
  '/dashboard': 'Retour au tableau de bord',
  '/profil/telechargements': 'Retour à mes téléchargements',
  '/admin/users': 'Retour aux comptes',
  '/profil': 'Retour au profil',
  '/facturation/dossiers': 'Retour aux dossiers',
  '/facturation/factures': 'Retour aux factures',
};

/** Libellé du bouton de retour : il dit où il ramène. */
export function originLabel(to) {
  const path = to.split(/[?#]/)[0];
  if (/^\/[a-z]+\/(new|\d+\/edit)$/.test(path)) return 'Retour au formulaire';
  if (/^\/facturation\/dossiers\/(nouveau|\d+\/modifier)$/.test(path)) return 'Retour au formulaire';
  if (/^\/facturation\/dossiers\/\d+$/.test(path)) return 'Retour au dossier';
  if (/^\/facturation\/factures\/\d+$/.test(path)) return 'Retour à la facture';
  const detail = path.match(/^\/([a-z]+)\/\d+$/);
  if (detail && DETAIL_LABELS[detail[1]]) return DETAIL_LABELS[detail[1]];
  return PAGE_LABELS[path] ?? 'Retour';
}

/**
 * Retour d'une fiche vers la page d'où l'on vient (liste filtrée, autre fiche,
 * notifications…), avec son état ; ouverte directement, vers la liste du module.
 * `listHref` : cible du fil d'Ariane, toujours la liste du module (filtres gardés
 * si l'on vient d'elle).
 * @param {string} listPath - Ex. '/bookings'.
 */
export function useOrigin(listPath) {
  const location = useLocation();
  const from = location.state?.from;
  if (!isInternalPath(from)) return { to: listPath, state: null, label: 'Retour à la liste', listHref: listPath };

  const fromList = from.split(/[?#]/)[0] === listPath;
  return {
    to: from,
    state: location.state?.fromState ?? null,
    label: fromList ? 'Retour à la liste' : originLabel(from),
    listHref: fromList ? from : listPath,
  };
}

/**
 * Page déclencheur du formulaire courant, ou `fallback` si on y est arrivé directement.
 * @param {string} fallback - Page par défaut du module (ex. '/bookings').
 */
export function useReturnTo(fallback) {
  const location = useLocation();
  const navigate = useNavigate();
  const candidate = location.state?.returnTo;
  const returnTo = isInternalPath(candidate?.to) ? { to: candidate.to, state: candidate.state ?? null } : { to: fallback, state: null };

  const goBack = useCallback(() => navigate(returnTo.to, { state: returnTo.state }), [navigate, returnTo.to, returnTo.state]);

  return { returnTo, goBack };
}

/**
 * Liste d'origine à transmettre à la fiche ouverte après un enregistrement, pour
 * son « Retour à la liste » : la page déclencheur si c'est la liste du module
 * (filtres compris), sinon rien (la fiche retombe sur la liste complète).
 * @param {{ to: string }} returnTo
 * @param {string} listPath - Ex. '/bookings'.
 */
export function listOriginOf(returnTo, listPath) {
  return returnTo.to.split('?')[0] === listPath ? returnTo.to : undefined;
}
