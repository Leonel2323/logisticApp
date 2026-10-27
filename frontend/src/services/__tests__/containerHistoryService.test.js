import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import * as service from '../containerHistoryService';

afterEach(() => vi.restoreAllMocks());

describe('containerHistoryService', () => {
  it('reads the report of one movement', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { movement: { id: 3 } } } });

    await expect(service.getMovementReport(5, 3)).resolves.toEqual({ movement: { id: 3 } });
    expect(get).toHaveBeenCalledWith('/containers/5/movements/3');
  });

  it('reads the history PDF as a blob, in the requested language', async () => {
    const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob });

    await expect(service.fetchContainerHistoryPdf(5, { lang: 'en' })).resolves.toBe(blob);
    await service.fetchContainerHistoryPdf(5);

    expect(get.mock.calls).toEqual([
      ['/containers/5/history/pdf', { params: { lang: 'en' }, responseType: 'blob' }],
      ['/containers/5/history/pdf', { params: undefined, responseType: 'blob' }],
    ]);
  });

  it('turns a refusal into its message, never a technical one', async () => {
    const body = new Blob([JSON.stringify({ success: false, error: 'Conteneur introuvable.' })], { type: 'application/json' });
    vi.spyOn(api, 'get').mockRejectedValue({ response: { status: 404, data: body } });

    await expect(service.fetchContainerHistoryPdf(99)).rejects.toMatchObject({ message: 'Conteneur introuvable.', status: 404 });
  });
});
