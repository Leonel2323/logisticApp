import { useTranslation } from 'react-i18next';
import StatCard from '../StatCard';

// 3 cartes : « Tous » sur toute la largeur d'un téléphone, les deux autres côte à côte ; 4 cartes : 2 × 2.
const GRIDS = {
  3: { grid: 'grid-cols-2 sm:grid-cols-3', first: 'col-span-2 sm:col-span-1' },
  4: { grid: 'grid-cols-2 lg:grid-cols-4', first: '' },
};

/** Taille de l'icône d'une carte (pastille de StatCard). */
export const CARD_ICON = 'h-4 w-4 sm:h-5 sm:w-5';

const percentOf = (count, total) => Math.round((count / total) * 100);

/**
 * Cartes de filtrage d'une liste : un compteur par valeur, la carte de valeur vide valant « Tous ». Chaque carte
 * est un bouton bascule (aria-pressed) ; un second clic sur la carte active revient à « Tous ». Les compteurs
 * viennent du serveur (`counts` de la liste, sous les autres filtres) : chiffre d'une carte = lignes obtenues.
 *
 * @param {Object} props
 * @param {string} props.label - nom de la région, ex. « Filtrer les dossiers par statut ».
 * @param {{ value: string, label: string, tone: string, icon?: import('react').ReactNode }[]} props.cards
 * @param {Object<string, number>} [props.counts] - { total, [valeur]: nombre }.
 * @param {string} props.selected - valeur du filtre ('' = tous).
 * @param {(value: string) => void} props.onSelect
 * @param {boolean} [props.loading] - squelette, jamais un faux zéro ; hors chargement, sans compteurs : un tiret.
 */
export default function FilterCards({ label, cards, counts, selected, onSelect, loading = false }) {
  const { t } = useTranslation('billing');
  const layout = GRIDS[cards.length] ?? GRIDS[4];
  const waiting = loading && !counts;

  return (
    <section aria-label={label}>
      <div className={`grid gap-3 ${layout.grid}`}>
        {cards.map((card, index) => {
          const all = card.value === '';
          const count = counts ? (all ? counts.total : (counts[card.value] ?? 0)) : null;
          const hint = !all && counts?.total > 0 ? t('filterCards.share', { percent: percentOf(count, counts.total) }) : undefined;
          let name;
          if (waiting) name = t('filterCards.loading', { label: card.label });
          else if (count == null) name = t('filterCards.unavailable', { label: card.label });
          else name = hint ? t('filterCards.nameShare', { label: card.label, count, hint }) : t('filterCards.name', { label: card.label, count });
          const active = selected === card.value;
          return (
            <div key={card.value || 'all'} className={`grid ${index === 0 ? layout.first : ''}`}>
              <StatCard
                variant="kpi"
                label={card.label}
                value={count ?? '—'}
                hint={hint}
                icon={card.icon}
                tone={card.tone}
                loading={waiting}
                name={name}
                active={active}
                onClick={() => onSelect(all || active ? '' : card.value)}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
