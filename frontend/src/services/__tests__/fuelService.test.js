import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api';
import { exportFuelCsv, getFuelStations, getFuelTransactions } from '../fuelService';

vi.mock('../api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('fuelService', () => {
  it('passes the filters of the list as query parameters', async () => {
    api.get.mockResolvedValue({ data: { success: true, data: { transactions: [], pagination: {} }, error: null } });

    await expect(getFuelTransactions({ vehicle_id: '7', page: 2 })).resolves.toEqual({ transactions: [], pagination: {} });
    expect(api.get).toHaveBeenCalledWith('/fuel', { params: { vehicle_id: '7', page: 2 } });
  });

  it('returns the stations list itself', async () => {
    api.get.mockResolvedValue({ data: { success: true, data: { stations: [{ name: 'Total', count: 2 }] }, error: null } });

    await expect(getFuelStations()).resolves.toEqual([{ name: 'Total', count: 2 }]);
  });

  it('downloads the CSV as a file with the name chosen by the server', async () => {
    const blob = new Blob(['\uFEFFDate;'], { type: 'text/csv' });
    api.get.mockResolvedValue({ data: blob, headers: { 'content-disposition': 'attachment; filename="carburant_2026-04-01_2026-04-30.csv"' } });

    await expect(exportFuelCsv({ date_from: '2026-04-01' })).resolves.toEqual({ blob, filename: 'carburant_2026-04-01_2026-04-30.csv' });
    expect(api.get).toHaveBeenCalledWith('/fuel/export', { params: { date_from: '2026-04-01' }, responseType: 'blob' });
  });

  it('falls back to a generic file name when the header is not readable', async () => {
    api.get.mockResolvedValue({ data: new Blob(['x']), headers: {} });

    await expect(exportFuelCsv()).resolves.toMatchObject({ filename: 'carburant.csv' });
  });

  it('reads the French error message of a refused export (JSON received as a file)', async () => {
    const message = 'Trop de transactions à exporter (12 345) : affinez les filtres (période, véhicule) pour en exporter 10 000 au plus.';
    const error = Object.assign(new Error('Request failed with status code 400'), {
      response: { status: 400, data: new Blob([JSON.stringify({ success: false, data: null, error: message })], { type: 'application/json' }) },
    });
    api.get.mockRejectedValue(error);

    await expect(exportFuelCsv()).rejects.toMatchObject({ status: 400, message });
  });

  it('never shows a technical message when the error body is not JSON', async () => {
    const error = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', response: undefined });
    api.get.mockRejectedValue(error);

    await expect(exportFuelCsv()).rejects.toMatchObject({ message: 'Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.' });
  });
});
