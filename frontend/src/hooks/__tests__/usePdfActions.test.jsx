import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePdfActions } from '../usePdfActions';

const h = vi.hoisted(() => ({ downloadBlob: vi.fn(), printBlob: vi.fn() }));
vi.mock('../../utils/pdfFiles', () => ({ downloadBlob: h.downloadBlob, printBlob: h.printBlob }));

const BLOB = new Blob(['%PDF-']);

beforeEach(() => vi.clearAllMocks());

describe('usePdfActions', () => {
  it('downloads under the given file name', async () => {
    const fetchPdf = vi.fn().mockResolvedValue(BLOB);
    const { result } = renderHook(() => usePdfActions(fetchPdf, 'bon.pdf'));

    await act(() => result.current.download());

    expect(h.downloadBlob).toHaveBeenCalledWith(BLOB, 'bon.pdf');
    expect(result.current.pending).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('prints', async () => {
    const { result } = renderHook(() => usePdfActions(vi.fn().mockResolvedValue(BLOB), 'bon.pdf'));
    await act(() => result.current.print());
    expect(h.printBlob).toHaveBeenCalledWith(BLOB);
  });

  it('says which action is running, and ignores a second request meanwhile', async () => {
    let finish;
    const fetchPdf = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const { result } = renderHook(() => usePdfActions(fetchPdf, 'bon.pdf'));

    let first;
    act(() => {
      first = result.current.download();
    });
    expect(result.current.pending).toBe('download');
    await act(() => result.current.print());
    expect(fetchPdf).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish(BLOB);
      await first;
    });
    expect(result.current.pending).toBeNull();
  });

  it('keeps the message of a failure, and clears it on the next try', async () => {
    const fetchPdf = vi.fn().mockRejectedValueOnce(new Error('Bon de sortie introuvable.')).mockResolvedValue(BLOB);
    const { result } = renderHook(() => usePdfActions(fetchPdf, 'bon.pdf'));

    await act(() => result.current.download());
    expect(result.current.error).toBe('Bon de sortie introuvable.');
    expect(h.downloadBlob).not.toHaveBeenCalled();

    await act(() => result.current.download());
    expect(result.current.error).toBeNull();
    expect(h.downloadBlob).toHaveBeenCalledTimes(1);
  });

  it('can clear the error by hand', async () => {
    const { result } = renderHook(() => usePdfActions(vi.fn().mockRejectedValue(new Error('x')), 'bon.pdf'));
    await act(() => result.current.print());
    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });
});
