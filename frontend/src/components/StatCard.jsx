/**
 * Carte d'indicateur réutilisable. `code` sert de nom accessible (aria-label)
 * et est aussi affiché, pour que le libellé lu et le libellé vu coïncident.
 *
 * @param {Object} props
 * @param {string} props.code - Nom accessible exact, ex. "QTE_BK".
 * @param {string} props.label - Libellé lisible, ex. "Quantité prévue".
 * @param {number|string} props.value
 * @param {string} [props.hint] - Information secondaire sous la valeur.
 */
export default function StatCard({ code, label, value, hint }) {
  return (
    <div role="group" aria-label={code} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
      <span className="label block text-xs leading-tight font-medium text-slate-600 sm:text-sm">{label}</span>
      <span className="value mt-1 block text-2xl font-semibold tabular-nums text-slate-900 sm:text-3xl">{value}</span>
      <span className="mt-1 block font-mono text-xs break-words text-slate-500">
        {code}
        {/* Sur mobile (cartes étroites), l'indication passe sous le code. */}
        {hint && (
          <span className="block font-sans sm:inline">
            <span className="hidden sm:inline"> · </span>
            {hint}
          </span>
        )}
      </span>
    </div>
  );
}
