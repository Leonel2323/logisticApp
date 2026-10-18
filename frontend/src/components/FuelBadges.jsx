import OriginLink from './OriginLink';
import StatusBadge from './StatusBadge';
import { AlertIcon } from './icons';
import { anomalyLabel } from '../utils/fuel';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

// Orange (comme le bandeau d'alerte de la liste) : à vérifier, pas une erreur. Texte 800 sur
// fond 50 : contraste ≈ 7:1 ; l'icône et le libellé portent le sens, jamais la couleur seule.
const ORANGE = 'bg-orange-50 text-orange-800 ring-orange-600/30';
const ANOMALY_COLORS = { suspecte: ORANGE, consommation_elevee: ORANGE, prix_litre_eleve: ORANGE };

function BadgeLabel({ children }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <AlertIcon className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

/**
 * Anomalies d'une transaction (rien si aucune, ou si le rôle ne les reçoit pas).
 * `compact` (tableau) : un seul badge « Suspecte », le détail en infobulle et pour le
 * lecteur d'écran ; sinon un badge par anomalie, avec son écart à la moyenne.
 */
export function AnomalyBadges({ anomalies, compact = false }) {
  if (!anomalies?.length) return null;
  const labels = anomalies.map(anomalyLabel);

  if (compact) {
    return (
      <span title={labels.join(' · ')}>
        <StatusBadge
          status="suspecte"
          colorMap={ANOMALY_COLORS}
          labelMap={{
            suspecte: (
              <BadgeLabel>
                Suspecte<span className="sr-only"> : {labels.join(', ')}</span>
              </BadgeLabel>
            ),
          }}
        />
      </span>
    );
  }

  return (
    <ul aria-label="Anomalies détectées" className="flex flex-wrap gap-1.5">
      {anomalies.map((anomaly, index) => (
        <li key={anomaly.code}>
          <StatusBadge status={anomaly.code} colorMap={ANOMALY_COLORS} labelMap={{ [anomaly.code]: <BadgeLabel>{labels[index]}</BadgeLabel> }} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Plaque du véhicule d'une transaction : lien vers sa fiche, ou texte si le véhicule a été
 * supprimé (sa fiche n'existe plus, l'historique garde la plaque).
 */
export function FuelVehicleLink({ vehicle, state, className = '' }) {
  if (!vehicle) return <span className="text-slate-500">Véhicule inconnu</span>;
  if (vehicle.is_deleted) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
        <span className="font-mono font-semibold tracking-wide text-slate-700">{vehicle.plate_number}</span>
        <span className="text-xs text-slate-500">(supprimé)</span>
      </span>
    );
  }
  return (
    <OriginLink
      to={`/vehicles/${vehicle.id}`}
      state={state}
      className={`inline-flex min-h-6 items-center rounded font-mono font-semibold tracking-wide text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING} ${className}`}
    >
      {vehicle.plate_number}
    </OriginLink>
  );
}
