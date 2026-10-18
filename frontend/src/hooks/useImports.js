import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as importService from '../services/importService';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from './useDebouncedValue';

// Données que l'import peut créer ou modifier.
// 'client' : l'import complète les téléphones des clients existants (fiches ouvertes).
// 'vehicle-stats' : les tracteurs et remorques créés changent les indicateurs de la flotte.
// '*-list-stats' : cartes des listes Bookings, Conteneurs et Clients.
const IMPORTED_QUERY_KEYS = [
  'bookings', 'booking', 'booking-stats', 'booking-list-stats',
  'containers', 'container', 'container-list-stats',
  'clients', 'client', 'client-list-stats',
  'vehicles', 'vehicle', 'vehicle-stats',
];

// Historique des fichiers : listes (toutes pages et filtres) et compteurs.
export const IMPORT_FILES_KEY = ['import-files'];
export const IMPORT_FILE_STATS_KEY = ['import-file-stats'];
export const importFileKey = (id) => ['import-file', String(id)];

function invalidateFiles(queryClient) {
  queryClient.invalidateQueries({ queryKey: IMPORT_FILES_KEY });
  queryClient.invalidateQueries({ queryKey: IMPORT_FILE_STATS_KEY });
}

/** Aperçu : aucune écriture, l'erreur éventuelle est affichée dans la page. */
export function usePreviewExcelImport() {
  return useMutation({
    mutationFn: (file) => importService.previewExcelImport(file),
  });
}

export function useCommitExcelImport() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (file) => importService.commitExcelImport(file),
    onSuccess: ({ report }) => {
      IMPORTED_QUERY_KEYS.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      const { created, errors } = report;
      const summary = `Import terminé : ${created.containers} conteneur(s) et ${created.bookings} booking(s) créés.`;
      showToast(errors.length ? `${summary} ${errors.length} ligne(s) en erreur.` : summary, 'success');
    },
    onError: (err) => {
      showToast(err.message || "Impossible d'importer le fichier.", 'error');
    },
  });
}

// ---------------------------------------------------------------------------
// Fichiers conservés (historique des téléversements)
// ---------------------------------------------------------------------------

export function useImportFiles(filters = {}) {
  return useQuery({
    queryKey: [...IMPORT_FILES_KEY, filters],
    queryFn: () => importService.getImportFiles(filters),
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

export function useImportFileStats() {
  return useQuery({ queryKey: IMPORT_FILE_STATS_KEY, queryFn: importService.getImportFileStats });
}

/** Analyse (aperçu) : le fichier entre dans l'historique, l'écran affiche le résultat ou la raison. */
export function useUploadImportFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file) => importService.uploadImportFile(file),
    onSuccess: () => invalidateFiles(queryClient),
  });
}

/** Import depuis la copie conservée : les données importées et l'historique sont relus. */
export function useCommitImportFile() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (id) => importService.commitImportFile(id),
    onSuccess: (file) => {
      IMPORTED_QUERY_KEYS.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      invalidateFiles(queryClient);
      if (file.kind === 'pdf') {
        showToast(`Booking « ${file.result?.booking?.booking_number ?? ''} » créé depuis le PDF.`, 'success');
        return;
      }
      const { created, errors } = file.result.report;
      const summary = `Import terminé : ${created.containers} conteneur(s) et ${created.bookings} booking(s) créés.`;
      showToast(errors.length ? `${summary} ${errors.length} ligne(s) en erreur.` : summary, 'success');
    },
  });
}

/** Comptes avec qui partager, recherche côté serveur (au plus 50), 250 ms après la frappe. */
export function useImportRecipients(query = '', { enabled = true } = {}) {
  const search = useDebouncedValue(query.trim(), 250);
  return useQuery({
    queryKey: ['import-recipients', search],
    queryFn: () => importService.getImportRecipients(search),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Variables : { id, userIds }. */
export function useShareImportFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, userIds }) => importService.shareImportFile(id, userIds),
    onSuccess: () => invalidateFiles(queryClient),
  });
}

/** Variables : { id, userId }. */
export function useUnshareImportFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, userId }) => importService.unshareImportFile(id, userId),
    onSuccess: () => invalidateFiles(queryClient),
  });
}

export function useDeleteImportFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => importService.deleteImportFile(id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: importFileKey(id) });
      invalidateFiles(queryClient);
    },
  });
}

/** Téléchargement : le navigateur enregistre le fichier sous son nom d'origine. */
export function useDownloadImportFile() {
  const { showToast } = useToast();
  return useMutation({
    mutationFn: async (file) => {
      const blob = await importService.downloadImportFile(file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.file_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Laisse au navigateur le temps de lancer l'enregistrement.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError: (err) => showToast(err.message || 'Téléchargement impossible. Réessayez.', 'error'),
  });
}

/** Relit un fichier conservé avec son aperçu (« Reprendre » depuis l'historique). */
export function useLoadImportFile() {
  return useMutation({ mutationFn: (id) => importService.getImportFile(id) });
}
