import { useNavigate } from 'react-router-dom';
import ClientForm, { EMPTY_CLIENT } from '../components/ClientForm';
import { useCreateClient } from '../hooks/useClients';
import { useToast } from '../context/ToastContext';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';
import { useFormDraft } from '../hooks/useDrafts';
import DraftFrame from '../components/form/DraftFrame';

const BREADCRUMB = [{ label: 'Clients', to: '/clients' }, { label: 'Nouveau client' }];

export default function ClientNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createClient = useCreateClient();
  // Annuler → page déclencheur ; création réussie → fiche du client créé.
  const { returnTo, goBack } = useReturnTo('/clients');
  // Brouillon repris (?brouillon=<id>) ou nouvelle saisie.
  const draft = useFormDraft('clients', EMPTY_CLIENT);

  return (
    <DraftFrame draft={draft}>
      <ClientForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title="Nouveau client"
        description="Le code client (CLI0001, CLI0002…) est attribué automatiquement à l’enregistrement."
        breadcrumb={BREADCRUMB}
        defaultValues={draft.values}
        draft={draft.config}
        save={(payload) => createClient.mutateAsync(payload)}
        onSaved={(client) => {
          showToast(client?.code ? `Client « ${client.name} » créé (${client.code}).` : 'Client créé.');
          navigate(`/clients/${client.id}`, { state: { from: listOriginOf(returnTo, '/clients') } });
        }}
        onLeave={goBack}
      />
    </DraftFrame>
  );
}
