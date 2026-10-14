import Combobox from './Combobox';
import { useBookingSearch } from '../hooks/useBookingSearch';

/**
 * Choix d'un booking dans un formulaire : recherche côté serveur (numéro,
 * compagnie ou client), sans limite au nombre de bookings, + liste déroulante.
 *
 * @param {Object} props
 * @param {number|string} [props.value] - id du booking choisi
 * @param {(id: number|null) => void} props.onChange - null quand le choix est effacé.
 * @param {string} [props.error]
 * @param {string} [props.hint] - Information discrète sous le champ.
 * @param {boolean} [props.required=false]
 */
export default function BookingSelect({ value, onChange, error, hint, required = false }) {
  const selectedId = value ? String(value) : '';
  const { options, loading, onSearch, selectedLabel } = useBookingSearch(selectedId);

  return (
    <Combobox
      id="booking_id"
      label="Booking"
      value={selectedId}
      selectedLabel={selectedLabel}
      options={options}
      onSearch={onSearch}
      loading={loading}
      onChange={(next) => onChange(next ? Number(next) : null)}
      placeholder="Rechercher par n°, compagnie ou client…"
      emptyMessage="Aucun booking trouvé."
      required={required}
      hint={hint}
      error={error}
    />
  );
}
