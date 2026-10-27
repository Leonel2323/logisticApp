import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { containerHistoryFileName, downloadBlob, exitDocumentFileName, printBlob } from '../pdfFiles';

const BLOB = new Blob(['%PDF-'], { type: 'application/pdf' });

beforeEach(() => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => 'blob:fake-url');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('exitDocumentFileName', () => {
  it('matches the file name given by the server', () => {
    expect(exitDocumentFileName('BS-2026-000012')).toBe('bon-de-sortie-BS-2026-000012.pdf');
  });
});

describe('containerHistoryFileName', () => {
  it('matches the file name given by the server', () => {
    expect(containerHistoryFileName('MSCU1234567')).toBe('historique-MSCU1234567.pdf');
  });
});

describe('downloadBlob', () => {
  it('clicks a temporary link carrying the file name, then cleans up', () => {
    const seen = {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function record() {
      seen.download = this.download;
      seen.href = this.href;
    });

    downloadBlob(BLOB, 'bon.pdf');

    expect(click).toHaveBeenCalledTimes(1);
    expect(seen).toEqual({ download: 'bon.pdf', href: 'blob:fake-url' });
    expect(document.querySelector('a[download]')).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
  });
});

describe('printBlob', () => {
  const refusingWindow = () => ({
    focus: () => {
      throw new Error('refusé');
    },
    print: vi.fn(),
  });

  it('prints from a hidden frame on the current page, then removes it', () => {
    printBlob(BLOB);

    const frame = document.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame.src).toBe('blob:fake-url');
    const print = vi.fn();
    Object.defineProperty(frame, 'contentWindow', { value: { focus: vi.fn(), print } });

    frame.dispatchEvent(new Event('load'));

    expect(print).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000);
    expect(document.querySelector('iframe')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
  });

  it('opens the PDF in a new tab when the frame cannot print', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({});
    printBlob(BLOB);
    const frame = document.querySelector('iframe');
    Object.defineProperty(frame, 'contentWindow', { value: refusingWindow() });

    frame.dispatchEvent(new Event('load'));

    expect(open).toHaveBeenCalledWith('blob:fake-url', '_blank', 'noopener');
  });

  it('cleans up at once when even the new tab is blocked', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    printBlob(BLOB);
    const frame = document.querySelector('iframe');
    Object.defineProperty(frame, 'contentWindow', { value: refusingWindow() });

    frame.dispatchEvent(new Event('load'));

    expect(document.querySelector('iframe')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake-url');
  });
});
