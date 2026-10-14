import { useState } from 'react';
import { useBooking, useBookings } from './useBookings';
import { useDebouncedValue } from './useDebouncedValue';

const RESULTS = 10;

/** « ZU1400003 — YANG MING — WOURI LOGISTICS » */
export function bookingLabel(booking) {
  return [booking.booking_number, booking.shipping_company, booking.client_name].filter(Boolean).join(' — ');
}

/**
 * Données d'un Combobox de booking, recherche côté serveur (numéro, compagnie ou
 * client) : aucune limite au nombre de bookings, contrairement à une liste préchargée.
 * @param {string|number} selectedId - id du booking choisi ('' si aucun), pour son libellé.
 */
export function useBookingSearch(selectedId) {
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const { data, isFetching } = useBookings({ ...(search && { search }), limit: RESULTS });
  // Le booking choisi peut ne pas figurer dans les résultats : chargé à part pour son libellé.
  const { data: selected } = useBooking(selectedId ? String(selectedId) : null);

  const options = (data?.bookings ?? []).map((booking) => ({
    value: String(booking.id),
    label: booking.booking_number,
    hint: [booking.shipping_company, booking.client_name].filter(Boolean).join(' · '),
  }));

  return {
    options,
    // Saisie pas encore envoyée (attente de frappe) ou réponse en route : les
    // options affichées ne correspondent pas encore à la saisie.
    loading: isFetching || query.trim() !== search,
    onSearch: setQuery,
    selectedLabel: selected ? bookingLabel(selected) : null,
  };
}
