import Combobox from './Combobox';
import { useClientSearch } from '../hooks/useClientSearch';

/**
 * Choix d'un client dans un formulaire : recherche par nom ou code côté
 * serveur (aucune limite au nombre de clients) + liste déroulante.
 *
 * @param {Object} props
 * @param {number|string} [props.value] - id du client choisi
 * @param {(id: number|null) => void} props.onChange - null quand le choix est effacé.
 * @param {string} [props.error]
 * @param {string} [props.hint]
 * @param {boolean} [props.required=false]
 * @param {string} [props.id='client_id']
 * @param {string} [props.label='Client']
 */
export default function ClientSelect({ value, onChange, error, hint, required = false, id = 'client_id', label = 'Client' }) {
  const selectedId = value ? String(value) : '';
  const { options, loading, onSearch, selectedLabel } = useClientSearch(selectedId);

  return (
    <Combobox
      id={id}
      label={label}
      value={selectedId}
      selectedLabel={selectedLabel}
      options={options}
      onSearch={onSearch}
      loading={loading}
      onChange={(next) => onChange(next ? Number(next) : null)}
      placeholder="Rechercher un client par nom ou code…"
      emptyMessage="Aucun client trouvé."
      required={required}
      hint={hint}
      error={error}
    />
  );
}
