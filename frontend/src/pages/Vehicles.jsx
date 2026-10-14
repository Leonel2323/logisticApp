import { useEffect, useState } from 'react';
import api from '../services/api';

// Page provisoire : la liste complète (filtres, tableau / cartes, pagination) arrive avec
// l'étape frontend du module Véhicules. L'API renvoie une page : { vehicles, pagination }.
export default function Vehicles() {
  const [total, setTotal] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api
      .get('/vehicles', { params: { limit: 1 } })
      .then(({ data }) => setTotal(data.data?.pagination?.total ?? 0))
      .catch(() => setFailed(true));
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-800">Véhicules</h1>
      <p className="mt-2 text-slate-500" aria-live="polite">
        {failed
          ? 'Impossible de charger les véhicules.'
          : total == null
            ? 'Chargement…'
            : `${total} véhicule${total > 1 ? 's' : ''}`}
      </p>
    </div>
  );
}
