import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as exportService from '../services/exportService';
import { downloadBlob } from '../utils/pdfFiles';
import { exportFileName } from '../utils/exports';

export const EXPORTS_KEY = ['exports'];

/** Exports conservés du compte (page, taille, module), page précédente gardée pendant le chargement. */
export function useExports(params) {
  return useQuery({
    queryKey: [...EXPORTS_KEY, params],
    queryFn: () => exportService.getExports(params),
    placeholderData: keepPreviousData,
  });
}

/** Télécharge le fichier d'un export sous son nom. */
export async function downloadExport(exportRow) {
  const blob = await exportService.fetchExportFile(exportRow.id);
  downloadBlob(blob, exportFileName(exportRow));
}

/** Crée un export puis lance son téléchargement ; la liste « Mes téléchargements » se met à jour. */
export function useCreateExport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Aucune donnée métier ne change : ni notifications ni tableau de bord à recalculer.
    meta: { readOnly: true },
    mutationFn: async (payload) => {
      const created = await exportService.createExport(payload);
      await downloadExport(created);
      return created;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXPORTS_KEY }),
  });
}

export function useRefreshExport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Aucune donnée métier ne change : ni notifications ni tableau de bord à recalculer.
    meta: { readOnly: true },
    mutationFn: (id) => exportService.refreshExport(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXPORTS_KEY }),
  });
}

export function useRenameExport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Aucune donnée métier ne change : ni notifications ni tableau de bord à recalculer.
    meta: { readOnly: true },
    mutationFn: ({ id, name }) => exportService.renameExport(id, name),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXPORTS_KEY }),
  });
}

export function useDeleteExport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Aucune donnée métier ne change : ni notifications ni tableau de bord à recalculer.
    meta: { readOnly: true },
    mutationFn: (id) => exportService.deleteExport(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXPORTS_KEY }),
  });
}
