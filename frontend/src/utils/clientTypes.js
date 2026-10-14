// Types de client : mêmes valeurs que le backend (constants/clientTypes.js).

export const CLIENT_TYPE_OPTIONS = [
  { value: 'client', label: 'Client' },
  { value: 'fournisseur', label: 'Fournisseur' },
  { value: 'salarie', label: 'Salarié' },
];

export const CLIENT_TYPE_VALUES = CLIENT_TYPE_OPTIONS.map((option) => option.value);

// Pour StatusBadge (colorMap / labelMap). Le libellé est toujours affiché :
// la couleur ne porte jamais seule l'information.
export const CLIENT_TYPE_LABELS = Object.fromEntries(CLIENT_TYPE_OPTIONS.map((o) => [o.value, o.label]));

export const CLIENT_TYPE_COLORS = {
  client: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  fournisseur: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  salarie: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};
