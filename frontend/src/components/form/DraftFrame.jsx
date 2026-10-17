import Loader from '../Loader';

/**
 * Page de création à brouillons (useFormDraft) : attend le brouillon repris avant d'afficher le
 * formulaire, dont les valeurs de départ ne sont lues qu'une fois. Le rappel des brouillons en
 * attente et l'avis « brouillon introuvable » sont affichés par le formulaire (FormLayout).
 *
 * @param {Object} props
 * @param {ReturnType<import('../../hooks/useDrafts').useFormDraft>} props.draft
 */
export default function DraftFrame({ draft, children }) {
  if (draft.status === 'loading') return <Loader inline label="Chargement du brouillon…" />;
  return children;
}
