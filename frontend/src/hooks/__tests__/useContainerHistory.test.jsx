import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { movementReportKey, useMovementReport } from '../useContainerHistory';

const h = vi.hoisted(() => ({ getMovementReport: vi.fn() }));
vi.mock('../../services/containerHistoryService', () => ({ getMovementReport: h.getMovementReport }));

function setup(hook) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, ...renderHook(hook, { wrapper }) };
}

beforeEach(() => vi.clearAllMocks());

describe('useMovementReport', () => {
  it('keys the report under its container: a change of the container refreshes it', () => {
    expect(movementReportKey(5, 3)).toEqual(['container', '5', 'movement', '3']);
    expect(movementReportKey('5', '3')).toEqual(movementReportKey(5, 3));
  });

  it('reads the report of the movement, only once there is one', async () => {
    h.getMovementReport.mockResolvedValue({ movement: { id: 3 } });
    const { result } = setup(() => useMovementReport(5, 3));
    await waitFor(() => expect(result.current.data).toEqual({ movement: { id: 3 } }));
    expect(h.getMovementReport).toHaveBeenCalledWith(5, 3);

    setup(() => useMovementReport(5, null));
    expect(h.getMovementReport).toHaveBeenCalledTimes(1);
  });

  it('does not retry a movement that does not exist', async () => {
    h.getMovementReport.mockRejectedValue(Object.assign(new Error('Mouvement introuvable.'), { status: 404 }));
    const { result } = setup(() => useMovementReport(5, 77));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(h.getMovementReport).toHaveBeenCalledTimes(1);
  });
});
