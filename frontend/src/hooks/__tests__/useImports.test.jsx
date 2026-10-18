import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IMPORT_FILES_KEY,
  IMPORT_FILE_STATS_KEY,
  useCommitImportFile,
  useDeleteImportFile,
  useDownloadImportFile,
  useShareImportFile,
  useUploadImportFile,
} from '../useImports';

const h = vi.hoisted(() => ({
  service: {
    uploadImportFile: vi.fn(),
    commitImportFile: vi.fn(),
    deleteImportFile: vi.fn(),
    shareImportFile: vi.fn(),
    downloadImportFile: vi.fn(),
  },
  showToast: vi.fn(),
}));

vi.mock('../../services/importService', () => h.service);
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const remove = vi.spyOn(queryClient, 'removeQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(hook, { wrapper });
  return { result, invalidate, remove };
}
const keys = (invalidate) => invalidate.mock.calls.map(([arg]) => arg.queryKey);

beforeEach(() => vi.clearAllMocks());

describe('historique des fichiers : cache tenu à jour', () => {
  it('an analysis adds the file to the history and its counters', async () => {
    h.service.uploadImportFile.mockResolvedValue({ id: 9 });
    const { result, invalidate } = setup(() => useUploadImportFile());

    await act(() => result.current.mutateAsync(new File(['x'], 'a.xlsx')));

    expect(keys(invalidate)).toEqual([IMPORT_FILES_KEY, IMPORT_FILE_STATS_KEY]);
  });

  it('an import refreshes the imported data and the history, and confirms in words', async () => {
    h.service.commitImportFile.mockResolvedValue({ id: 9, kind: 'excel', result: { report: { created: { containers: 4, bookings: 2 }, errors: [] } } });
    const { result, invalidate } = setup(() => useCommitImportFile());

    await act(() => result.current.mutateAsync(9));

    expect(keys(invalidate)).toEqual(expect.arrayContaining([['bookings'], ['containers'], ['clients'], ['vehicles'], IMPORT_FILES_KEY, IMPORT_FILE_STATS_KEY]));
    expect(h.showToast).toHaveBeenCalledWith('Import terminé : 4 conteneur(s) et 2 booking(s) créés.', 'success');
  });

  it('names the booking created from a PDF', async () => {
    h.service.commitImportFile.mockResolvedValue({ id: 12, kind: 'pdf', result: { booking: { id: 120, booking_number: 'ZU1425001' } } });
    const { result } = setup(() => useCommitImportFile());

    await act(() => result.current.mutateAsync(12));

    expect(h.showToast).toHaveBeenCalledWith('Booking « ZU1425001 » créé depuis le PDF.', 'success');
  });

  it('a deletion drops the file detail and refreshes the history, never the imported data', async () => {
    h.service.deleteImportFile.mockResolvedValue(null);
    const { result, invalidate, remove } = setup(() => useDeleteImportFile());

    await act(() => result.current.mutateAsync(9));

    expect(remove).toHaveBeenCalledWith({ queryKey: ['import-file', '9'] });
    expect(keys(invalidate)).toEqual([IMPORT_FILES_KEY, IMPORT_FILE_STATS_KEY]);
  });

  it('a share sends the chosen accounts', async () => {
    h.service.shareImportFile.mockResolvedValue({ id: 9, shares: [] });
    const { result } = setup(() => useShareImportFile());

    await act(() => result.current.mutateAsync({ id: 9, userIds: [3, 4] }));

    expect(h.service.shareImportFile).toHaveBeenCalledWith(9, [3, 4]);
  });
});

describe('téléchargement', () => {
  it('saves the file under its original name', async () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    h.service.downloadImportFile.mockResolvedValue(blob);
    URL.createObjectURL = vi.fn(() => 'blob:fichier');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { result } = setup(() => useDownloadImportFile());

    await act(() => result.current.mutateAsync({ id: 12, file_name: 'Réservation n°1.pdf' }));

    expect(h.service.downloadImportFile).toHaveBeenCalledWith(12);
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(click.mock.contexts[0].download).toBe('Réservation n°1.pdf');
    click.mockRestore();
  });

  it('says why a download failed', async () => {
    h.service.downloadImportFile.mockRejectedValue(new Error('Fichier introuvable.'));
    const { result } = setup(() => useDownloadImportFile());

    await expect(act(() => result.current.mutateAsync({ id: 99, file_name: 'x.pdf' }))).rejects.toThrow('Fichier introuvable.');
    expect(h.showToast).toHaveBeenCalledWith('Fichier introuvable.', 'error');
  });
});
