// Décompte par valeur d'une colonne (cartes de filtrage des listes). La requête porte les mêmes filtres que la
// liste, sauf celui qui est décompté : le chiffre d'une carte est le nombre de lignes obtenues en la choisissant.

/** { total, [valeur]: nombre } ; une valeur absente vaut 0, une valeur inconnue ne compte que dans le total. */
function tally(rows, values) {
  const counts = Object.fromEntries(values.map((value) => [value, 0]));
  let total = 0;
  rows.forEach(({ value, count }) => {
    const n = Number(count);
    total += n;
    if (Object.hasOwn(counts, value)) counts[value] = n;
  });
  return { total, ...counts };
}

async function facetCounts(query, column, values) {
  const rows = await query.select(`${column} as value`).count({ count: '*' }).groupBy(column);
  return tally(rows, values);
}

module.exports = { tally, facetCounts };
