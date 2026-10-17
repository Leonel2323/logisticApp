import { vi } from 'vitest';

// Double de hooks/useDrafts pour les tests de pages : aucun brouillon enregistré, formulaire
// rendu tel quel (valeurs de départ reçues). Les brouillons ont leurs propres tests.
//   vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));

export const draftsKey = (resource) => ['drafts', resource];
export const draftKey = (id) => ['draft', String(id)];

export const useDrafts = vi.fn(() => ({ data: [] }));
export const useOwnDrafts = vi.fn(() => []);
export const useDraft = vi.fn(() => ({ data: undefined, isLoading: false }));
export const useSaveDraft = vi.fn(() => ({ mutateAsync: vi.fn() }));
export const useDeleteDraft = vi.fn(() => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }));

export const useFormDraft = vi.fn((resource, defaults) => ({
  status: 'ready',
  values: defaults,
  resumedId: null,
  config: {
    resource,
    missing: false,
    id: null,
    savedAt: null,
    label: () => '',
    save: vi.fn(async (id, payload) => ({ id: id ?? 1, updated_at: '2026-10-16T09:00:00.000Z', ...payload })),
    discard: vi.fn(async () => {}),
    onSaved: vi.fn(),
  },
}));
