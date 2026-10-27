import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shareLinksKey, useCreateShareLink, useDestinationSuggestions, useExitDocuments, useRevokeShareLink, useShareLinks } from '../useExitDocuments';

const h = vi.hoisted(() => ({
  getExitDocuments: vi.fn(),
  getShareLinks: vi.fn(),
  createShareLink: vi.fn(),
  revokeShareLink: vi.fn(),
  getDestinationSuggestions: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/exitDocumentService', () => ({
  getExitDocuments: h.getExitDocuments,
  getShareLinks: h.getShareLinks,
  createShareLink: h.createShareLink,
  revokeShareLink: h.revokeShareLink,
  getDestinationSuggestions: h.getDestinationSuggestions,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, ...renderHook(hook, { wrapper }) };
}

beforeEach(() => vi.clearAllMocks());

describe('useExitDocuments', () => {
  it('reads the slips of a container, once there is a container', async () => {
    h.getExitDocuments.mockResolvedValue([{ id: 1 }]);
    const { result } = setup(() => useExitDocuments(5));
    await waitFor(() => expect(result.current.data).toEqual([{ id: 1 }]));
    expect(h.getExitDocuments).toHaveBeenCalledWith(5);

    setup(() => useExitDocuments(undefined));
    setup(() => useExitDocuments(5, { enabled: false }));
    expect(h.getExitDocuments).toHaveBeenCalledTimes(1);
  });
});

describe('share links', () => {
  it('reads the links of a slip only when asked', async () => {
    h.getShareLinks.mockResolvedValue([{ id: 3, state: 'active' }]);
    const { result } = setup(() => useShareLinks(9, { enabled: true }));
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    setup(() => useShareLinks(9, { enabled: false }));
    expect(h.getShareLinks).toHaveBeenCalledTimes(1);
  });

  it('keys the links under their slip', () => {
    expect(shareLinksKey(9)).toEqual(['exit-document', '9', 'links']);
    expect(shareLinksKey('9')).toEqual(shareLinksKey(9));
  });

  it('creates a link, returns the token, and refreshes the list', async () => {
    h.createShareLink.mockResolvedValue({ token: 'T'.repeat(43), url: 'https://x/bon/T', link: { id: 4 } });
    const { queryClient, result } = setup(() => useCreateShareLink());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const created = await act(async () => result.current.mutateAsync({ documentId: 9, data: { expires_in_hours: 24 } }));

    expect(h.createShareLink).toHaveBeenCalledWith(9, { expires_in_hours: 24 });
    expect(created.token).toHaveLength(43);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['exit-document', '9', 'links'] });
  });

  it('revokes a link, confirms with a toast, and refreshes the list even when refused', async () => {
    h.revokeShareLink.mockResolvedValueOnce({ id: 4, state: 'revoked' }).mockRejectedValueOnce(new Error('Lien de partage introuvable.'));
    const { queryClient, result } = setup(() => useRevokeShareLink());
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(async () => result.current.mutateAsync({ documentId: 9, linkId: 4 }));
    expect(h.showToast).toHaveBeenCalledWith('Lien révoqué : il ne donne plus accès au bon.', 'success');

    await expect(act(async () => result.current.mutateAsync({ documentId: 9, linkId: 5 }))).rejects.toThrow('introuvable');
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});

describe('useDestinationSuggestions', () => {
  it('suggests the places already used, as options, searching on the server', async () => {
    h.getDestinationSuggestions.mockImplementation(async (q) => (q ? ['Parc Bonabéri'] : ['CAMRAIL Bonabéri', 'Parc Bonabéri']));
    const { result } = setup(() => useDestinationSuggestions());

    await waitFor(() => expect(result.current.options).toHaveLength(2));
    expect(result.current.options[0]).toEqual({ value: 'CAMRAIL Bonabéri', label: 'CAMRAIL Bonabéri' });

    act(() => result.current.onSearch('parc'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(h.getDestinationSuggestions).toHaveBeenCalledWith('parc'));
    await waitFor(() => expect(result.current.options).toEqual([{ value: 'Parc Bonabéri', label: 'Parc Bonabéri' }]));
    expect(result.current.loading).toBe(false);
  });

  it('does not search before it is enabled', () => {
    setup(() => useDestinationSuggestions({ enabled: false }));
    expect(h.getDestinationSuggestions).not.toHaveBeenCalled();
  });
});
