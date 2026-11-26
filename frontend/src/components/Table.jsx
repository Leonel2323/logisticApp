import { useTranslation } from 'react-i18next';

/**
 * @typedef {Object} TableColumn
 * @property {string} key - Clé de la colonne (propriété de chaque ligne), sauf si `render` est fourni.
 * @property {string} label - Libellé affiché dans l'en-tête de colonne.
 * @property {(row: Object) => import('react').ReactNode} [render] - Rendu personnalisé de la cellule ; reçoit la ligne complète.
 * @property {boolean} [wrap] - Texte long autorisé à passer à la ligne (sinon cellule sur une seule ligne).
 * @property {'left'|'right'} [align='left'] - 'right' pour les nombres (montants, quantités) : ils se
 *   comparent d'un coup d'œil, unités et décimales alignées.
 */

// Sous 768 px (md), chaque ligne devient une carte : cellules empilées, chacune
// précédée du libellé de sa colonne (data-label).
const STACKED = {
  wrapper: 'md:overflow-x-auto md:rounded-lg md:border md:border-slate-200',
  table: 'w-full text-sm max-md:block md:min-w-full md:divide-y md:divide-slate-200',
  thead: 'bg-slate-50 max-md:sr-only',
  tbody: 'max-md:block max-md:space-y-3 md:divide-y md:divide-slate-100 md:bg-white',
  row: 'max-md:block max-md:rounded-lg max-md:border max-md:border-slate-200 max-md:bg-white max-md:px-4 max-md:py-2 max-md:shadow-sm md:odd:bg-white md:even:bg-slate-50/60 md:hover:bg-slate-50',
  messageRow: 'max-md:block max-md:rounded-lg max-md:border max-md:border-slate-200 max-md:bg-white',
  th: 'px-4 py-3',
  td: 'max-md:flex max-md:min-h-11 max-md:items-center max-md:justify-between max-md:gap-4 max-md:py-1.5 max-md:text-right max-md:empty:hidden max-md:before:shrink-0 max-md:before:text-left max-md:before:font-medium max-md:before:text-slate-500 max-md:before:content-[attr(data-label)] md:px-4 md:py-3',
};

// Tableau conservé sur mobile (colonnes courtes, ex. chiffres) : marges réduites
// sur petit écran, défilement horizontal dans son cadre en dernier recours.
const COMPACT = {
  wrapper: 'overflow-x-auto rounded-lg border border-slate-200',
  table: 'min-w-full divide-y divide-slate-200 text-sm',
  thead: 'bg-slate-50',
  tbody: 'divide-y divide-slate-100 bg-white',
  // Survol : slate-50 au plus foncé, pour que le texte secondaire (slate-500) garde 4,5:1 (WCAG 1.4.3).
  row: 'odd:bg-white even:bg-slate-50/60 hover:bg-slate-50',
  messageRow: '',
  th: 'px-2 py-3 sm:px-4',
  td: 'px-2 py-3 sm:px-4',
};

/**
 * Tableau générique et réutilisable : aucune colonne ni logique spécifique
 * à une ressource n'est codée en dur ici.
 *
 * Responsive : par défaut, sous 768 px, chaque ligne s'affiche en carte ; au-delà,
 * tableau classique qui défile horizontalement dans son cadre si besoin. Un seul
 * tableau dans le DOM : les rôles explicites conservent la sémantique de tableau
 * même quand le CSS le transforme en cartes.
 *
 * @param {Object} props
 * @param {TableColumn[]} props.columns
 * @param {Object[]} props.data
 * @param {boolean} [props.loading=false]
 * @param {string} [props.emptyMessage] - par défaut « Aucune donnée. », dans la langue de l'interface
 * @param {boolean} [props.stack=true] - false : reste un tableau compact sur mobile.
 */
export default function Table({ columns, data, loading = false, emptyMessage, stack = true }) {
  const { t } = useTranslation('common');
  const css = stack ? STACKED : COMPACT;

  const fullWidthCell = (content) => (
    <tr role="row" className={css.messageRow}>
      <td
        role="cell"
        colSpan={columns.length}
        className={`px-4 py-10 text-center text-slate-500 ${stack ? 'block md:table-cell' : ''}`}
      >
        {content}
      </td>
    </tr>
  );

  return (
    <div className={css.wrapper}>
      <table role="table" className={css.table}>
        <thead role="rowgroup" className={css.thead}>
          <tr role="row">
            {columns.map((column) => (
              <th
                key={column.key}
                role="columnheader"
                scope="col"
                className={`whitespace-nowrap font-medium text-slate-600 ${column.align === 'right' ? 'text-right' : 'text-left'} ${css.th}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" aria-busy={loading} className={css.tbody}>
          {loading
            ? fullWidthCell(
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600"
                    aria-hidden="true"
                  />
                  {t('loading')}
                </span>
              )
            : data.length === 0
              ? fullWidthCell(emptyMessage ?? t('list.noData'))
              : data.map((row, index) => (
                  <tr key={row.id ?? index} role="row" className={css.row}>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        role="cell"
                        data-label={column.label}
                        className={`text-slate-700 ${css.td} ${column.wrap ? 'md:min-w-36 md:whitespace-normal' : 'md:whitespace-nowrap'} ${
                          column.align === 'right' ? 'text-right md:text-right' : ''
                        }`}
                      >
                        {column.render ? column.render(row) : row[column.key]}
                      </td>
                    ))}
                  </tr>
                ))}
        </tbody>
      </table>
    </div>
  );
}
