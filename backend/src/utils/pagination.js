// Pagination et recherche communes aux modèles (véhicules, chauffeurs) : 10 lignes par
// défaut, 100 au maximum.
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

function pageOf(filters = {}) {
  const page = Number(filters.page) > 0 ? Math.floor(Number(filters.page)) : 1;
  const limit = Number(filters.limit) > 0 ? Math.min(Math.floor(Number(filters.limit)), MAX_LIMIT) : DEFAULT_LIMIT;
  return { page, limit, offset: (page - 1) * limit };
}

function pagination(page, limit, count) {
  const total = Number(count);
  return { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) };
}

// % et _ sont des jokers de LIKE : « ?search=_ » renverrait toutes les lignes.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

const fullName = (first, last) => [first, last].filter(Boolean).join(' ') || null;

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, pageOf, pagination, escapeLike, fullName };
