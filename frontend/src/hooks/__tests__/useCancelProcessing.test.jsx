import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCancelContainerProcessing } from '../useContainers';

const { cancelContainerProcessing, showToast } = vi.hoisted(() => ({
  cancelContainerProcessing: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../services/containerService', () => ({ cancelContainerProcessing }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const STATS = {
  booking: { id: 101, status: 'cloture', end_date: '2026-12-31' },
  details: [
    { type: '40FT', qte_bk: 1, qte_enl: 1, solde: 0, pct: 100 },
    { type: '20FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
    { type: '10FT', qte_bk: 0, qte_enl: 0, solde: 0, pct: 0 },
  ],
  total: { qte_bk: 1, qte_enl: 1, solde: 0, pct: 100 },
  alerts: { is_late: false, is_almost_done: false, is_empty: false },
};
const LIST_KEY = ['containers', { booking_id: '101', limit: 100 }];
const STATS_KEY = ['booking-stats', '101'];
const VARIABLES = { id: 7, reason: 'Mauvais conteneur scanné', bookingId: '101', type: '40FT' };

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  queryClient.setQueryData(STATS_KEY, STATS);
  queryClient.setQueryData(LIST_KEY, { containers: [{ id: 7, type: '40FT', is_processed: true }] });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useCancelContainerProcessing(), { wrapper });
  return { queryClient, result, invalidate };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-10T10:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useCancelContainerProcessing', () => {
  it('sends the reason, then updates the stats and the list at once, and confirms', async () => {
    cancelContainerProcessing.mockResolvedValue({ id: 7, is_processed: false });
    const { queryClient, result, invalidate } = setup();

    await act(() => result.current.mutateAsync(VARIABLES));

    expect(cancelContainerProcessing).toHaveBeenCalledWith(7, 'Mauvais conteneur scanné');
    expect(queryClient.getQueryData(STATS_KEY).total).toEqual({ qte_bk: 1, qte_enl: 0, solde: 1, pct: 0 });
    // Plus aucun conteneur traité : le booking n'a plus rien commencé.
    expect(queryClient.getQueryData(STATS_KEY).booking.status).toBe('en_attente');
    expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(false);
    expect(showToast).toHaveBeenCalledWith('Traitement annulé : le conteneur est de nouveau à traiter.', 'success');
    expect(invalidate.mock.calls.map(([arg]) => arg.queryKey)).toEqual([
      ['containers'], ['booking-stats'], ['booking'], ['bookings'], ['client'], ['booking-list-stats'], ['container-list-stats'], ['container', '7'],
      // Le bon de sortie de la sortie annulée est annulé avec elle.
      ['container', '7', 'exit-documents'],
      // La mission née du traitement est annulée : véhicules et chauffeurs rafraîchis.
      ['vehicles'], ['vehicle-stats'], ['vehicle'], ['drivers'], ['driver-stats'], ['driver'],
    ]);
  });

  it('leaves the cache untouched when the server refuses (the dialog shows why)', async () => {
    cancelContainerProcessing.mockRejectedValue(new Error("Ce conteneur n'est pas marqué comme traité."));
    const { queryClient, result } = setup();

    await act(() => result.current.mutateAsync(VARIABLES).catch(() => {}));

    expect(queryClient.getQueryData(STATS_KEY)).toEqual(STATS);
    expect(queryClient.getQueryData(LIST_KEY).containers[0].is_processed).toBe(true);
    expect(showToast).not.toHaveBeenCalled();
  });
});
