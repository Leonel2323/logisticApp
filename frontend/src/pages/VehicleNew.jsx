import { useNavigate } from 'react-router-dom';
import VehicleForm, { EMPTY_VEHICLE } from '../components/VehicleForm';
import { useCreateVehicle } from '../hooks/useVehicles';
import { useToast } from '../context/ToastContext';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';

export default function VehicleNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createVehicle = useCreateVehicle();
  // Annuler → page déclencheur (liste filtrée…) ; création réussie → fiche du véhicule.
  const { returnTo, goBack } = useReturnTo('/vehicles');
  // Le fil d'Ariane ramène à la liste telle qu'on l'a quittée, comme « Annuler ».
  const listHref = listOriginOf(returnTo, '/vehicles') ?? '/vehicles';

  return (
    <VehicleForm
      mode="create"
      title="Nouveau véhicule"
      description="Tracteur, remorque ou camion de la flotte ; l’immatriculation est enregistrée en majuscules, sans espace ni tiret."
      breadcrumb={[{ label: 'Véhicules', to: listHref }, { label: 'Nouveau véhicule' }]}
      defaultValues={EMPTY_VEHICLE}
      save={(payload) => createVehicle.mutateAsync(payload)}
      onSaved={(vehicle) => {
        showToast(vehicle?.plate_number ? `Véhicule « ${vehicle.plate_number} » créé.` : 'Véhicule créé.');
        navigate(`/vehicles/${vehicle.id}`, { state: { from: listHref } });
      }}
      onLeave={goBack}
    />
  );
}
