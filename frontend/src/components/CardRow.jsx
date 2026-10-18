/**
 * Ligne d'information d'une carte de liste (mobile, tablette) : icône, libellé lu aux lecteurs
 * d'écran, valeur. À placer dans un <dl>.
 * L'icône s'aligne sur la première ligne du texte (h-5 = interligne de text-sm), même quand la
 * valeur occupe deux lignes ; `tall` : valeur qui est un lien de 44 px sur mobile (cible tactile).
 *
 * @param {Object} props
 * @param {import('react').ReactNode} props.icon
 * @param {string} props.label
 * @param {boolean} [props.tall=false]
 * @param {import('react').ReactNode} props.children
 */
export default function CardRow({ icon, label, tall = false, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <dt className={`flex w-4 shrink-0 items-center justify-center text-slate-400 ${tall ? 'h-11 sm:h-6' : 'h-5'}`}>
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 flex-1 leading-5">{children}</dd>
    </div>
  );
}
