import { useState } from 'react';
import Combobox from './Combobox';
import { useBooking, useBookings } from '../hooks/useBookings';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

const RESULTS = 10;

/** « ZU1400003 — YANG MING — WOURI LOGISTICS » */
function labelFor(booking) {
  return [booking.booking_number, booking.shipping_company, booking.client_name].filter(Boolean).join(' — ');
}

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
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const { data, isFetching } = useBookings({ ...(search && { search }), limit: RESULTS });
  const selectedId = value ? String(value) : '';
  // Le booking choisi peut ne pas figurer dans les résultats : chargé à part pour son libellé.
  const { data: selected } = useBooking(selectedId || null);

  const options = (data?.bookings ?? []).map((booking) => ({
    value: String(booking.id),
    label: booking.booking_number,
    hint: [booking.shipping_company, booking.client_name].filter(Boolean).join(' · '),
  }));

  return (
    <Combobox
      id="booking_id"
      label="Booking"
      value={selectedId}
      selectedLabel={selected ? labelFor(selected) : null}
      options={options}
      onSearch={setQuery}
      // Saisie pas encore envoyée ou réponse en route : options pas encore à jour.
      loading={isFetching || query.trim() !== search}
      onChange={(next) => onChange(next ? Number(next) : null)}
      placeholder="Rechercher par n°, compagnie ou client…"
      emptyMessage="Aucun booking trouvé."
      required={required}
      hint={hint}
      error={error}
    />
  );
}
