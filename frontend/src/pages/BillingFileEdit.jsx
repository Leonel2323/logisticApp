import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BillingFileForm, { fileToValues } from '../components/billing/BillingFileForm';
import NotFound from '../components/NotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon } from '../components/icons';
import { ListError, SECONDARY_BUTTON } from '../components/billing/billingUi';
import { useBillingFile, useUpdateBillingFile } from '../hooks/useBilling';
import { useToast } from '../context/ToastContext';
import { useOrigin, useReturnTo } from '../hooks/useReturnTo';
import { readId } from '../utils/listParams';
import { FILES_PATH } from '../utils/billing';

/** Modification d'un dossier ouvert ; un dossier annulé ou facturé ne change plus (retour à sa fiche). */
export default function BillingFileEdit() {
  const { t } = useTranslation('billing');
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const validId = readId(id);
  const { data: file, isLoading, isError, error, isFetchedAfterMount, refetch } = useBillingFile(validId);
  const updateFile = useUpdateBillingFile();

  const detailHref = `${FILES_PATH}/${id}`;
  const originState = { from: location.state?.from, fromState: location.state?.fromState };
  const { goBack } = useReturnTo(detailHref);
  const { listHref } = useOrigin(FILES_PATH);

  const backLink = (
    <Link to={FILES_PATH} className={SECONDARY_BUTTON}>
      <ArrowLeftIcon className="h-4 w-4" />
      {t('fileDetail.backToList')}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title={t('fileDetail.notFound')} message={t('fileDetail.notFoundText')} backLink={backLink} />;
  }
  if (isError) {
    return (
      <div className="mx-auto max-w-4xl">
        <ListError message={error?.message} onRetry={() => refetch()} />
      </div>
    );
  }
  // Pré-rempli une seule fois, avec des données fraîches (une version en cache pourrait être périmée).
  if (isLoading || !file || !isFetchedAfterMount) return <Loader inline label={`${t('fileDetail.loading')}…`} />;

  if (file.status !== 'ouvert') {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p role="status" className="text-sm text-slate-700">
          {t('fileDetail.frozenHint')}
        </p>
        <Link to={detailHref} state={originState} className={`${SECONDARY_BUTTON} mt-4`}>
          <ArrowLeftIcon className="h-4 w-4" />
          {file.number}
        </Link>
      </div>
    );
  }

  return (
    <BillingFileForm
      key={file.id}
      mode="edit"
      title={t('fileForm.editTitle', { number: file.number })}
      description={t('fileForm.editDescription')}
      breadcrumb={[
        { label: t('files.title'), to: listHref },
        { label: file.number, to: detailHref, state: originState },
        { label: t('fileDetail.edit') },
      ]}
      defaultValues={fileToValues(file)}
      save={(changes) => updateFile.mutateAsync({ id: file.id, data: changes })}
      onSaved={(saved) => {
        if (saved) showToast(t('fileForm.updated', { number: saved.number }));
        navigate(detailHref, { state: originState });
      }}
      onLeave={goBack}
    />
  );
}
