import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BillingFileForm, { EMPTY_FILE } from '../components/billing/BillingFileForm';
import DraftFrame from '../components/form/DraftFrame';
import { useCreateBillingFile } from '../hooks/useBilling';
import { useFormDraft } from '../hooks/useDrafts';
import { useToast } from '../context/ToastContext';
import { readId } from '../utils/listParams';
import { FILES_PATH } from '../utils/billing';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';

/**
 * Ouverture d'un dossier DEB : ?booking_id=<id> (depuis la fiche d'un booking) le présélectionne avec son client ;
 * ?client_id=<id> (depuis la fiche d'un client) présélectionne le client.
 */
export default function BillingFileNew() {
  const { t } = useTranslation('billing');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createFile = useCreateBillingFile();
  // Annuler → page déclencheur (liste ou fiche du booking) ; ouverture réussie → fiche du dossier.
  const { returnTo, goBack } = useReturnTo(FILES_PATH);
  const [searchParams] = useSearchParams();
  const bookingId = readId(searchParams.get('booking_id'));
  const clientId = readId(searchParams.get('client_id'));
  const draft = useFormDraft('billing_files', {
    ...EMPTY_FILE,
    booking_id: bookingId ? Number(bookingId) : '',
    client_id: clientId ? Number(clientId) : '',
  });

  return (
    <DraftFrame draft={draft}>
      <BillingFileForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title={t('fileForm.createTitle')}
        description={t('fileForm.createDescription')}
        breadcrumb={[{ label: t('files.title'), to: FILES_PATH }, { label: t('fileForm.createTitle') }]}
        defaultValues={draft.values}
        draft={draft.config}
        save={(payload) => createFile.mutateAsync(payload)}
        onSaved={(file) => {
          showToast(t('fileForm.created', { number: file.number }));
          navigate(`${FILES_PATH}/${file.id}`, { state: { from: listOriginOf(returnTo, FILES_PATH) } });
        }}
        onLeave={goBack}
      />
    </DraftFrame>
  );
}
