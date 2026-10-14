import NotFound from './NotFound';

/** Conteneur inexistant, supprimé ou id invalide : explication et chemin de retour. */
export default function ContainerNotFound({ backLink }) {
  return <NotFound title="Conteneur introuvable" message="Ce conteneur n'existe pas ou a été supprimé." backLink={backLink} />;
}
