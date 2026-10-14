import { formatDate, todayInDouala } from './date';

// Alerte un mois avant l'échéance : le temps de renouveler le permis.
const WARNING_DAYS = 30;
const DAY_MS = 86_400_000;

// Écart en jours entre deux dates « AAAA-MM-JJ » (calcul en UTC : aucun décalage horaire).
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * Validité d'un permis à une date (Douala par défaut), ou null sans date d'expiration.
 * @param {string|null} expiry - « AAAA-MM-JJ »
 * @param {string} [today]
 * @returns {{ state: 'expired'|'soon'|'valid', label: string }|null}
 */
export function permitValidity(expiry, today = todayInDouala()) {
  if (!expiry) return null;
  const date = expiry.slice(0, 10);
  const days = daysBetween(today, date);
  if (days < 0) return { state: 'expired', label: `Expiré depuis le ${formatDate(date)}` };
  if (days === 0) return { state: 'soon', label: "Expire aujourd'hui" };
  if (days <= WARNING_DAYS) return { state: 'soon', label: `Expire le ${formatDate(date)} (dans ${days} jour${days > 1 ? 's' : ''})` };
  return { state: 'valid', label: `Valide jusqu'au ${formatDate(date)}` };
}
