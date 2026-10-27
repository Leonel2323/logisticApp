// Simulation de hooks/useExports pour les tests des listes : le menu « Exporter » s'affiche sans
// client React Query. `exportsMock.create` enregistre les demandes d'export (module, format, filtres).
import { vi } from 'vitest';

export const exportsMock = { create: vi.fn() };

const mutation = (fn) => ({ mutate: fn, isPending: false });

export const EXPORTS_KEY = ['exports'];
export const useCreateExport = () => mutation(exportsMock.create);
export const useRefreshExport = () => mutation(vi.fn());
export const useRenameExport = () => mutation(vi.fn());
export const useDeleteExport = () => mutation(vi.fn());
export const useExports = () => ({ data: undefined, isLoading: true });
export const downloadExport = vi.fn();
