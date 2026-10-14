/**
 * Indicateur de chargement. Par défaut plein écran (démarrage de l'application) ;
 * `inline` pour une section de page, avec un libellé adapté.
 *
 * @param {Object} props
 * @param {boolean} [props.inline=false]
 * @param {string} [props.label='Chargement...']
 */
export default function Loader({ inline = false, label = 'Chargement...' }) {
  return (
    <div className={inline ? 'flex items-center justify-center py-12' : 'flex min-h-dvh items-center justify-center bg-slate-50'}>
      <div role="status" aria-live="polite" className="flex items-center gap-3 text-slate-500">
        <span
          className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600 motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span>{label}</span>
      </div>
    </div>
  );
}
