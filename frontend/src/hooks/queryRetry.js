// Un 404 ne se corrigera pas en réessayant : on l'affiche tout de suite au lieu
// d'attendre les 3 tentatives par défaut de React Query.
export function retryUnlessNotFound(failureCount, error) {
  return error?.status !== 404 && failureCount < 3;
}
