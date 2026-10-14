import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useContainers } from '../hooks/useContainers';
import { useHereAsReturn } from '../hooks/useReturnTo';

// Seul le total est affiché pour l'instant : une page d'un élément suffit,
// le nombre de conteneurs vient de pagination.total.
const COUNT_FILTERS = { limit: 1 };

export default function Containers() {
  const navigate = useNavigate();
  // Formulaire de création ouvert d'ici : « Annuler » y ramène.
  const here = useHereAsReturn();
  // Bouton affiché selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('containers:create');
  const { data, isLoading, isError, error, refetch } = useContainers(COUNT_FILTERS);

  let content;
  if (isLoading) {
    content = (
      <p role="status" className="mt-2 flex items-center gap-2 text-slate-500">
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600"
          aria-hidden="true"
        />
        Chargement...
      </p>
    );
  } else if (isError) {
    content = (
      <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-6 text-center">
        <p role="alert" className="text-sm text-red-700">
          {error?.message || 'Impossible de charger les conteneurs.'}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-3 min-h-11 rounded border border-red-300 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
        >
          Réessayer
        </button>
      </div>
    );
  } else {
    content = <p className="mt-2 text-slate-500">{data?.pagination?.total ?? 0} conteneur(s)</p>;
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-800">Conteneurs</h1>
        {canCreate && (
          <button
            type="button"
            onClick={() => navigate('/containers/new', { state: { returnTo: here } })}
            className="min-h-11 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            Nouveau conteneur
          </button>
        )}
      </div>
      {content}
    </div>
  );
}
