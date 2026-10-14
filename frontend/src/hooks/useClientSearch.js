import { useState } from 'react';
import { useClient, useClients } from './useClients';
import { useDebouncedValue } from './useDebouncedValue';

const RESULTS = 10;

/**
 * Données d'un Combobox de client, recherche côté serveur (nom ou code) :
 * aucune limite au nombre de clients, contrairement à une liste préchargée.
 * @param {string} selectedId - id du client choisi ('' si aucun), pour son libellé.
 */
export function useClientSearch(selectedId) {
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const { data, isFetching } = useClients({ ...(search && { search }), limit: RESULTS });
  const { data: selected } = useClient(selectedId ? String(selectedId) : null);

  const options = (data?.clients ?? []).map((client) => ({ value: String(client.id), label: client.name, hint: client.code }));

  return {
    options,
    // Saisie pas encore envoyée (attente de frappe) ou réponse en route : les
    // options affichées ne correspondent pas encore à la saisie.
    loading: isFetching || query.trim() !== search,
    onSearch: setQuery,
    selectedLabel: selected?.name ?? null,
  };
}
