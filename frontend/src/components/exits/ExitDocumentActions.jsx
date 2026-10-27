import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchExitDocumentPdf } from '../../services/exitDocumentService';
import { usePdfActions } from '../../hooks/usePdfActions';
import { exitDocumentFileName } from '../../utils/pdfFiles';
import { DownloadIcon, PrinterIcon, ShareIcon } from '../icons';
import { PRIMARY, SECONDARY } from './styles';

/**
 * Télécharger, imprimer et partager un bon de sortie, en un clic chacun. Le PDF est lu sur le serveur
 * (jamais mis en cache) dans la langue du compte. Partager n'est proposé qu'à qui peut traiter les
 * conteneurs, et pas pour un bon annulé (le serveur refuserait).
 *
 * @param {Object} props
 * @param {{ id: number, document_number: string, cancelled_at?: string|null }} props.document
 * @param {() => void} [props.onShare] - absent : pas de bouton « Partager »
 * @param {boolean} [props.primary=false] - « Télécharger » en bouton principal (écran de succès)
 */
export default function ExitDocumentActions({ document, onShare, primary = false }) {
  const { t } = useTranslation('exits');
  const number = document.document_number;
  const fetchPdf = useCallback(() => fetchExitDocumentPdf(document.id), [document.id]);
  const { download, print, pending, error } = usePdfActions(fetchPdf, exitDocumentFileName(number));
  const canShare = Boolean(onShare) && !document.cancelled_at;

  return (
    <div>
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={download}
          disabled={Boolean(pending)}
          aria-label={t('pdfActions.downloadAria', { number })}
          className={primary ? PRIMARY : SECONDARY}
        >
          <DownloadIcon className="h-4 w-4" />
          {pending === 'download' ? t('pdfActions.downloading') : t('pdfActions.download')}
        </button>
        <button type="button" onClick={print} disabled={Boolean(pending)} aria-label={t('pdfActions.printAria', { number })} className={SECONDARY}>
          <PrinterIcon className="h-4 w-4" />
          {pending === 'print' ? t('pdfActions.printing') : t('pdfActions.print')}
        </button>
        {canShare && (
          <button type="button" onClick={onShare} aria-label={t('pdfActions.shareAria', { number })} className={SECONDARY}>
            <ShareIcon className="h-4 w-4" />
            {t('pdfActions.share')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
