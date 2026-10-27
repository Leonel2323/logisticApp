import { useCallback, useState } from 'react';
import { downloadBlob, printBlob } from '../utils/pdfFiles';

/**
 * Télécharger / imprimer un PDF reçu du serveur. `fetchPdf()` renvoie un Blob (lève une erreur dont le
 * message est déjà dans la langue de l'utilisateur). Une seule action à la fois ; l'erreur reste affichable.
 *
 * @param {() => Promise<Blob>} fetchPdf
 * @param {string} fileName
 * @returns {{ download: () => Promise<void>, print: () => Promise<void>, pending: null|'download'|'print', error: string|null, clearError: () => void }}
 */
export function usePdfActions(fetchPdf, fileName) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);

  const run = useCallback(
    async (kind, use) => {
      if (pending) return;
      setPending(kind);
      setError(null);
      try {
        use(await fetchPdf());
      } catch (err) {
        setError(err?.message || null);
      } finally {
        setPending(null);
      }
    },
    [fetchPdf, pending]
  );

  const download = useCallback(() => run('download', (blob) => downloadBlob(blob, fileName)), [run, fileName]);
  const print = useCallback(() => run('print', (blob) => printBlob(blob)), [run]);
  const clearError = useCallback(() => setError(null), []);

  return { download, print, pending, error, clearError };
}
