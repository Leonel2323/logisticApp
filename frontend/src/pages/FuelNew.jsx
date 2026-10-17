import { useNavigate } from 'react-router-dom';
import FuelForm, { emptyFuel } from '../components/FuelForm';
import { useCreateFuelTransaction } from '../hooks/useFuel';
import { useToast } from '../context/ToastContext';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';
import { useFormDraft } from '../hooks/useDrafts';
import DraftFrame from '../components/form/DraftFrame';
import { formatDate } from '../utils/date';

export default function FuelNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createTransaction = useCreateFuelTransaction();
  // Annuler → page déclencheur (liste filtrée…) ; enregistrement réussi → fiche du ravitaillement.
  const { returnTo, goBack } = useReturnTo('/fuel');
  // Le fil d'Ariane ramène à la liste telle qu'on l'a quittée, comme « Annuler ».
  const listHref = listOriginOf(returnTo, '/fuel') ?? '/fuel';
  // Brouillon repris (?brouillon=<id>) ou formulaire vierge daté du jour de l'ouverture (valeurs
  // lues une seule fois par le formulaire : pas de changement de date à minuit passé).
  const draft = useFormDraft('fuel', emptyFuel());

  return (
    <DraftFrame draft={draft}>
      <FuelForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title="Nouveau ravitaillement"
        description="Saisissez le ticket de carburant : le coût par litre, la distance et la consommation sont calculés automatiquement."
        breadcrumb={[{ label: 'Carburant', to: listHref }, { label: 'Nouveau ravitaillement' }]}
        defaultValues={draft.values}
        draft={draft.config}
        save={(payload) => createTransaction.mutateAsync(payload)}
        onSaved={(transaction) => {
          const plate = transaction?.vehicle?.plate_number;
          showToast(`Ravitaillement du ${formatDate(transaction.transaction_date)} enregistré${plate ? ` (${plate})` : ''}.`);
          navigate(`/fuel/${transaction.id}`, { state: { from: listHref } });
        }}
        onLeave={goBack}
      />
    </DraftFrame>
  );
}
