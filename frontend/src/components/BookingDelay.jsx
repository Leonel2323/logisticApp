import { ClockIcon } from './icons';

const plural = (count) => `${count} jour${count > 1 ? 's' : ''}`;

/**
 * Jours écoulés depuis la date de fin d'un booking, en clair :
 * - en retard (des conteneurs restent à enlever) : « Retard : 12 jours », en rouge ;
 * - date dépassée sans rien à enlever (booking vide) : mention neutre ;
 * - clôturé : rien — une opération terminée n'est jamais présentée comme un retard.
 *
 * @param {Object} props
 * @param {'en_attente'|'en_cours'|'retard'|'cloture'} props.status
 * @param {number} [props.daysPastEnd=0] - Jours depuis la date de fin (heure de Douala).
 */
export default function BookingDelay({ status, daysPastEnd = 0 }) {
  const days = Number(daysPastEnd) || 0;
  if (days <= 0 || status === 'cloture') return null;

  if (status === 'retard') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-red-700 ring-1 ring-inset ring-red-600/20">
        <ClockIcon className="h-3.5 w-3.5" />
        Retard : {plural(days)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-500/20">
      <ClockIcon className="h-3.5 w-3.5" />
      Fin dépassée de {plural(days)}
    </span>
  );
}
