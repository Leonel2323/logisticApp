import { formatDate, todayInDouala } from './date';

// Catégorie de permis exigée par type de véhicule (mêmes valeurs que le serveur : constants/drivers.js).
// La catégorie enregistrée est la plus élevée du permis (B → C → D → E) : camion porteur C au moins,
// tracteur + semi-remorque E.
export const VEHICLE_PERMIT_CATEGORIES = {
  TRACTEUR_SEMI: ['E'],
  PORTEUR: ['C', 'D', 'E'],
};

const VEHICLE_PHRASES = { TRACTEUR_SEMI: 'un tracteur + semi-remorque', PORTEUR: 'un camion porteur' };
const orList = (values) => (values.length > 1 ? `${values.slice(0, -1).join(', ')} ou ${values.at(-1)}` : values[0]);

/** Le permis de cette catégorie permet-il ce type de véhicule ? (type sans exigence : oui) */
export function permitFitsVehicle(category, vehicleType) {
  const required = VEHICLE_PERMIT_CATEGORIES[vehicleType];
  return !required || required.includes(category);
}

/** « catégorie E », « catégorie C, D ou E » ; null pour un type sans exigence. */
export function requiredPermitText(vehicleType) {
  const required = VEHICLE_PERMIT_CATEGORIES[vehicleType];
  return required ? `catégorie ${orList(required)}` : null;
}

/** Pourquoi le permis de ce chauffeur ne permet pas ce véhicule (le serveur refusera : 409), sinon null. */
export function permitMismatch(driver, vehicleType) {
  if (!driver || permitFitsVehicle(driver.permit_category, vehicleType)) return null;
  const requirement = `${VEHICLE_PHRASES[vehicleType]} exige la ${requiredPermitText(vehicleType)}.`;
  return driver.permit_category ? `Permis de catégorie ${driver.permit_category} : ${requirement}` : `Catégorie du permis non renseignée : ${requirement}`;
}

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

/**
 * Étiquette courte d'un permis pour un tableau ou une carte (le détail complet reste dans
 * `permitValidity`). Vert au-delà de 30 jours, orange jusqu'à l'échéance, rouge une fois échu ;
 * le libellé porte toujours le sens (la couleur n'est jamais seule).
 * @param {string|null} expiry - « AAAA-MM-JJ »
 * @param {string} [today]
 * @returns {{ state: 'none'|'expired'|'soon'|'valid', label: string, days: number|null }}
 */
export function permitBadge(expiry, today = todayInDouala()) {
  if (!expiry) return { state: 'none', label: 'Non renseigné', days: null };
  const days = daysBetween(today, expiry.slice(0, 10));
  if (days < 0) return { state: 'expired', label: 'Expiré', days };
  if (days === 0) return { state: 'soon', label: "Expire aujourd'hui", days };
  if (days <= WARNING_DAYS) return { state: 'soon', label: `Dans ${days} j`, days };
  return { state: 'valid', label: 'Valide', days };
}
