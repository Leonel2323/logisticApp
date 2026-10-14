import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Navigation des formulaires (règle commune, CLAUDE.md) :
 * - création réussie → page propriétaire de ce qui a été créé ;
 * - modification réussie → fiche de l'élément ;
 * - annulation / abandon → page déclencheur, telle qu'on l'a quittée.
 *
 * La page déclencheur est transmise dans l'état de navigation (jamais dans
 * l'URL) : `navigate(cible, { state: { returnTo: useHereAsReturn() } })`.
 */

/** Chemin interne sûr : « /… » mais pas « //hôte » (adresse externe). */
function isInternalPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

/** La page courante comme destination de retour (adresse + son propre état). */
export function useHereAsReturn() {
  const location = useLocation();
  return useMemo(
    () => ({ to: `${location.pathname}${location.search}`, state: location.state ?? null }),
    [location.pathname, location.search, location.state]
  );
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
