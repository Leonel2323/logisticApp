import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import { downloadImportFile, shareImportFile, uploadImportFile } from '../importService';

afterEach(() => vi.restoreAllMocks());

describe('importService — fichiers conservés', () => {
  it('sends the file in the multipart field « file »', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true, data: { id: 9 } } });
    const file = new File(['%PDF'], 'confirmation.pdf', { type: 'application/pdf' });

    await expect(uploadImportFile(file)).resolves.toEqual({ id: 9 });
    const [url, form] = post.mock.calls[0];
    expect(url).toBe('/imports/files');
    expect(form.get('file')).toBe(file);
  });

  it('shares with the chosen accounts', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { success: true, data: { id: 9 } } });

    await shareImportFile(9, [3]);

    expect(post).toHaveBeenCalledWith('/imports/files/9/shares', { user_ids: [3] });
  });

  it('downloads the content as binary', async () => {
    const blob = new Blob(['x']);
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: blob });

    await expect(downloadImportFile(9)).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith('/imports/files/9/download', { responseType: 'blob' });
  });

  it('reads the French message of a refusal sent as binary', async () => {
    const body = new Blob([JSON.stringify({ success: false, data: null, error: 'Fichier introuvable.' })], { type: 'application/json' });
    vi.spyOn(api, 'get').mockRejectedValue({ response: { status: 404, data: body } });

    await expect(downloadImportFile(99)).rejects.toMatchObject({ message: 'Fichier introuvable.', status: 404 });
  });

  it('never shows a technical message when the refusal is unreadable or the network is down', async () => {
    vi.spyOn(api, 'get')
      .mockRejectedValueOnce({ response: { status: 500, data: new Blob(['<html>']) } })
      .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });

    await expect(downloadImportFile(9)).rejects.toMatchObject({ message: 'Téléchargement impossible. Réessayez.' });
    await expect(downloadImportFile(9)).rejects.toMatchObject({ message: 'Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.' });
  });
});
