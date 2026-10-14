import { Link } from 'react-router-dom';
import { ACTION_TONES } from './actionTones';

/**
 * Bouton d'action en pied de carte : lien (`to`) ou bouton (`onClick`), coloré selon `tone`.
 * Sur les très petits écrans (< 375 px) seule l'icône reste visible, le texte étant gardé pour
 * les lecteurs d'écran (nom accessible complet dans `label`) et en infobulle (`title`).
 */
export default function CardAction({ to, state, onClick, tone = 'view', label, text, icon }) {
  const className = `inline-flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border bg-white px-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${ACTION_TONES[tone].card}`;
  const content = (
    <>
      {icon}
      <span className="hidden min-[375px]:inline">{text}</span>
    </>
  );

  if (to) {
    return (
      <Link to={to} state={state} aria-label={label} title={text} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={label} title={text} className={className}>
      {content}
    </button>
  );
}
