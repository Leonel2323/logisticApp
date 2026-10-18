/**
 * Couleur propre à chaque type d'action, partagée par les icônes des tableaux (IconAction) et les
 * boutons des cartes (CardAction) : voir = bleu ciel, modifier = indigo, affecter = vert,
 * annuler un traitement = ambre, supprimer = rouge. Toutes les teintes de texte atteignent le
 * contraste AA (≥ 4,5:1) sur blanc.
 */
export const ACTION_TONES = {
  view: {
    icon: 'text-sky-600 hover:bg-sky-50 hover:text-sky-700 focus-visible:ring-sky-400',
    card: 'border-sky-200 text-sky-700 hover:bg-sky-50 focus-visible:ring-sky-400',
  },
  edit: {
    icon: 'text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:ring-indigo-400',
    card: 'border-indigo-200 text-indigo-700 hover:bg-indigo-50 focus-visible:ring-indigo-400',
  },
  assign: {
    icon: 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 focus-visible:ring-emerald-400',
    card: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 focus-visible:ring-emerald-400',
  },
  // Action courante sans couleur propre (ex. réinitialiser un mot de passe).
  neutral: {
    icon: 'text-slate-600 hover:bg-slate-100 hover:text-slate-800 focus-visible:ring-slate-400',
    card: 'border-slate-200 text-slate-700 hover:bg-slate-50 focus-visible:ring-slate-400',
  },
  // Retour en arrière réversible (ex. annuler un traitement) : ambre, comme son bouton de tableau.
  warning: {
    icon: 'text-amber-700 hover:bg-amber-50 hover:text-amber-800 focus-visible:ring-amber-500',
    card: 'border-amber-200 text-amber-800 hover:bg-amber-50 focus-visible:ring-amber-500',
  },
  danger: {
    icon: 'text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:ring-red-400',
    card: 'border-red-200 text-red-700 hover:bg-red-50 focus-visible:ring-red-400',
  },
};
