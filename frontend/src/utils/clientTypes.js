// Catégories de client : mêmes valeurs que le backend (constants/clientTypes.js), dans le même
// ordre. Chacune a son libellé court (badges, cartes, listes) et sa définition (aide du formulaire).

export const CLIENT_TYPE_OPTIONS = [
  {
    value: 'intermediaire',
    label: 'Intermédiaire',
    description: 'Entreprise ou opérateur qui organise le transport pour le compte de tiers.',
  },
  {
    value: 'imp_exp',
    label: 'IMP/EXP',
    longLabel: 'Importateur / Exportateur (IMP/EXP)',
    description: 'Entreprise industrielle ou commerciale qui importe ou exporte des volumes importants.',
  },
  {
    value: 'hinterland',
    label: 'Hinterland',
    description: 'Client présentant des spécificités douanières ou opérationnelles particulières.',
  },
  {
    value: 'particulier',
    label: 'Particulier',
    description: 'Client individuel.',
  },
];

export const CLIENT_TYPE_VALUES = CLIENT_TYPE_OPTIONS.map((option) => option.value);

// Liste de choix du formulaire : libellé complet (« Importateur / Exportateur (IMP/EXP) »).
export const CLIENT_TYPE_SELECT_OPTIONS = CLIENT_TYPE_OPTIONS.map((option) => ({ value: option.value, label: option.longLabel ?? option.label }));

// Pour StatusBadge (colorMap / labelMap). Le libellé est toujours affiché :
// la couleur ne porte jamais seule l'information.
export const CLIENT_TYPE_LABELS = Object.fromEntries(CLIENT_TYPE_OPTIONS.map((o) => [o.value, o.label]));

export const CLIENT_TYPE_DESCRIPTIONS = Object.fromEntries(CLIENT_TYPE_OPTIONS.map((o) => [o.value, o.description]));

// Teintes reprises des anciens types (client → IMP/EXP, fournisseur → Intermédiaire,
// salarié → Particulier) : un client repris garde sa couleur. Hinterland : sarcelle.
export const CLIENT_TYPE_COLORS = {
  intermediaire: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  imp_exp: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  hinterland: 'bg-teal-50 text-teal-800 ring-teal-600/20',
  particulier: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};
