import NotFound from './NotFound';

/** Client inexistant, supprimé ou id invalide : explication et chemin de retour. */
export default function ClientNotFound({ backLink }) {
  return <NotFound title="Client introuvable" message="Ce client n'existe pas ou a été supprimé." backLink={backLink} />;
}
