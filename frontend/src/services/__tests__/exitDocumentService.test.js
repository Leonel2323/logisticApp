import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import publicApi from '../publicApi';
import * as service from '../exitDocumentService';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const ok = (data) => Promise.resolve({ data: { data } });

describe('exitDocumentService — utilisateurs connectés', () => {
  it('targets the exit document endpoints', async () => {
    const get = vi.spyOn(api, 'get').mockImplementation(() => ok('ok'));
    const post = vi.spyOn(api, 'post').mockImplementation(() => ok('ok'));
    const del = vi.spyOn(api, 'delete').mockImplementation(() => ok('ok'));

    await service.getExitDocuments(5);
    await service.getExitDocument(9);
    await service.getDestinationSuggestions('cam');
    await service.getDestinationSuggestions('');
    await service.getShareLinks(9);
    await service.createShareLink(9, { expires_in_hours: 24, language: 'en' });
    await service.revokeShareLink(9, 3);

    expect(get.mock.calls).toEqual([
      ['/containers/5/exit-documents'],
      ['/exit-documents/9'],
      ['/exit-documents/destinations', { params: { q: 'cam' } }],
      ['/exit-documents/destinations', { params: {} }],
      ['/exit-documents/9/links'],
    ]);
    expect(post).toHaveBeenCalledWith('/exit-documents/9/links', { expires_in_hours: 24, language: 'en' });
    expect(del).toHaveBeenCalledWith('/exit-documents/9/links/3');
  });

  it('reads the PDF as a blob, in the requested language', async () => {
    const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob });

    await expect(service.fetchExitDocumentPdf(9, { lang: 'en' })).resolves.toBe(blob);
    await service.fetchExitDocumentPdf(9);

    expect(get.mock.calls[0]).toEqual(['/exit-documents/9/pdf', { params: { lang: 'en' }, responseType: 'blob' }]);
    expect(get.mock.calls[1]).toEqual(['/exit-documents/9/pdf', { params: undefined, responseType: 'blob' }]);
  });

  it('turns the error of a blob response into its message, never a technical one', async () => {
    const body = new Blob([JSON.stringify({ success: false, error: 'Bon de sortie introuvable.' })], { type: 'application/json' });
    vi.spyOn(api, 'get').mockRejectedValue(Object.assign(new Error('Request failed'), { response: { status: 404, data: body } }));

    await expect(service.fetchExitDocumentPdf(9)).rejects.toMatchObject({ message: 'Bon de sortie introuvable.', status: 404 });
  });

  it('says the network is down in plain words, without a response', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));

    const error = await service.fetchExitDocumentPdf(9).catch((e) => e);

    expect(error.message).toBe('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.');
  });

  it('falls back on a generic message when the blob is not JSON', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(Object.assign(new Error('x'), { response: { status: 500, data: new Blob(['<html>']) } }));
    const error = await service.fetchExitDocumentPdf(9).catch((e) => e);
    expect(error.message).toBe('Une erreur est survenue.');
  });
});

describe('exitDocumentService — public (sans compte)', () => {
  it('calls the public endpoints', async () => {
    const get = vi.spyOn(publicApi, 'get').mockImplementation(() => ok({ document_number: 'BS-2026-000012' }));

    await service.getSharedDocument('t'.repeat(43), { lang: 'en' });
    await service.getSharedDocument('t'.repeat(43));
    await service.verifyExitDocument('BS-2026-000012', 'ABCDEFGH2345');

    expect(get.mock.calls).toEqual([
      [`/public/exit-documents/${'t'.repeat(43)}`, { params: { lang: 'en' } }],
      [`/public/exit-documents/${'t'.repeat(43)}`, { params: undefined }],
      ['/public/exit-documents/verify/BS-2026-000012/ABCDEFGH2345'],
    ]);
  });

  it('reads the shared PDF as a blob', async () => {
    const blob = new Blob(['%PDF-']);
    const get = vi.spyOn(publicApi, 'get').mockResolvedValue({ data: blob });
    await expect(service.fetchSharedPdf('t'.repeat(43), { lang: 'fr' })).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith(`/public/exit-documents/${'t'.repeat(43)}/pdf`, { params: { lang: 'fr' }, responseType: 'blob' });
  });

  it('never sends the session token, only the language', () => {
    localStorage.setItem('token', 'abc.def.ghi');
    const [{ fulfilled }] = publicApi.interceptors.request.handlers.filter(Boolean);

    const config = fulfilled({ headers: {} });

    expect(config.headers).not.toHaveProperty('Authorization');
    expect(config.headers['Accept-Language']).toBe('fr');
  });
});
