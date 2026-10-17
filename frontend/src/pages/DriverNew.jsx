import { useNavigate } from 'react-router-dom';
import DriverForm, { EMPTY_DRIVER } from '../components/DriverForm';
import { useCreateDriver } from '../hooks/useDrivers';
import { useToast } from '../context/ToastContext';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';
import { useFormDraft } from '../hooks/useDrafts';
import DraftFrame from '../components/form/DraftFrame';
import { driverCreatedMessage } from '../utils/driverTypes';

export default function DriverNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createDriver = useCreateDriver();
  // Annuler → page déclencheur (liste filtrée…) ; création réussie → fiche du chauffeur.
  const { returnTo, goBack } = useReturnTo('/drivers');
  // Le fil d'Ariane ramène à la liste telle qu'on l'a quittée, comme « Annuler ».
  const listHref = listOriginOf(returnTo, '/drivers') ?? '/drivers';

  // Brouillon repris (?brouillon=<id>) ou nouvelle saisie.
  const draft = useFormDraft('drivers', EMPTY_DRIVER);

  return (
    <DraftFrame draft={draft}>
      <DriverForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title="Nouveau chauffeur"
        description="Identité, permis de conduire et statut. Le véhicule s’affecte ensuite depuis la liste ou la fiche du chauffeur."
        breadcrumb={[{ label: 'Chauffeurs', to: listHref }, { label: 'Nouveau chauffeur' }]}
        defaultValues={draft.values}
        draft={draft.config}
        save={(payload) => createDriver.mutateAsync(payload)}
        onSaved={(driver) => {
          showToast(driverCreatedMessage(driver));
          navigate(`/drivers/${driver.id}`, { state: { from: listHref } });
        }}
        onLeave={goBack}
      />
    </DraftFrame>
  );
}
