// Initiales des deux premiers mots alphabétiques ("SONARA 1" → "SO",
// "GOLFE DE GUINEE" → "GD") : un numéro d'ordre n'est pas une initiale.
export function initials(name = '') {
  const words = name.match(/\p{L}+/gu) ?? [];
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return letters.toUpperCase();
}
