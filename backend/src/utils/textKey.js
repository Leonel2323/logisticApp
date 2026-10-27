// Clé de comparaison d'un nom : minuscules, sans accents ni ponctuation, espaces réduits. Deux tiers ou deux
// libellés de même clé sont le même : « Trésor public » = « TRESOR  PUBLIC ». Même règle que la migration
// 20261031000001_billing_foundations (name_key, label_key uniques en base).
function textKey(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

module.exports = { textKey };
