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
