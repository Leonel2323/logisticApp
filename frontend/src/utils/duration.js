// Durées affichées (temps de séjour, temps passé sur le parc ou dehors) : même écriture que le PDF de
// l'historique (backend/src/services/containerHistoryPdfService.js), pour que l'écran et le document disent pareil.

/** « 10 j 5 h », « 2 h 05 min », « 45 min » (fr) ; « 10 d 5 h » (en). null si la durée est inconnue. */
export function formatDuration(minutes, language = 'fr') {
  if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return null;
  const total = Math.max(0, Math.floor(Number(minutes)));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  const day = language === 'en' ? 'd' : 'j';
  if (days > 0) return hours > 0 ? `${days} ${day} ${hours} h` : `${days} ${day}`;
  if (hours > 0) return rest > 0 ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
  return `${rest} min`;
}
