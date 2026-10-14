/**
 * Formate une date d'API ("YYYY-MM-DD") en JJ/MM/AAAA.
 * Découpe la chaîne plutôt que de passer par new Date(), qui l'interpréterait
 * en UTC et afficherait la veille selon le fuseau du navigateur.
 * @param {string|null|undefined} value
 * @returns {string}
 */
export function formatDate(value) {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

/** Date du jour à Douala (AAAA-MM-JJ), la même référence que le serveur. */
export function todayInDouala(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
