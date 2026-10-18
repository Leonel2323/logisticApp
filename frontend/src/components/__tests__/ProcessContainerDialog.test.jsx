import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProcessContainerDialog from '../ProcessContainerDialog';

const h = vi.hoisted(() => ({
  useMarkContainerProcessed: vi.fn(),
  useVehicleSearch: vi.fn(),
  useDrivers: vi.fn(),
  mutate: vi.fn(),
  refetch: vi.fn(),
  onSearch: vi.fn(),
}));

vi.mock('../../hooks/useContainers', () => ({ useMarkContainerProcessed: h.useMarkContainerProcessed }));
vi.mock('../../hooks/useVehicles', () => ({ useVehicleSearch: h.useVehicleSearch }));
vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));

const JEAN = { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga' };
// Ce que renvoie GET /vehicles?status=disponible : le serveur filtre le statut, l'écran le type.
const VEHICLES = [
  { id: 4, plate_number: 'TRSRLT0004', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI', status: 'disponible', driver_id: 12, driver: JEAN },
  { id: 5, plate_number: 'CMSRLT0005', trailer_plate_number: null, type: 'PORTEUR', status: 'disponible', driver_id: null, driver: null },
  { id: 6, plate_number: 'SRCE0007', trailer_plate_number: null, type: 'REMORQUE', status: 'disponible', driver_id: null, driver: null },
];
const DRIVERS = [
  { id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122', status: 'actif', vehicle_id: 4, vehicle_plate: 'TRSRLT0004' },
  { id: 13, first_name: 'Awa', last_name: 'Ndiaye', phone: null, status: 'actif', vehicle_id: null, vehicle_plate: null },
  { id: 14, first_name: 'Eric', last_name: 'Tchana', phone: null, status: 'inactif', vehicle_id: null, vehicle_plate: null },
];
const CONTAINER_40 = { id: 501, container_number: 'MSCU1234567', type: '40HC' };
const CONTAINER_20 = { id: 502, container_number: 'MSCU7654321', type: '20FT' };

function renderDialog(container = CONTAINER_40, props = {}) {
  const onClose = vi.fn();
  render(<ProcessContainerDialog open container={container} bookingId="103" onClose={onClose} {...props} />);
  return { onClose, dialog: screen.getByRole('dialog', { name: `Marquer traité ${container.container_number}` }) };
}

const optionTexts = (dialog) => within(dialog).getAllByRole('option').map((option) => option.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  h.useMarkContainerProcessed.mockReturnValue({ mutate: h.mutate, isPending: false });
  h.useVehicleSearch.mockReturnValue({ vehicles: VEHICLES, total: 3, isLoading: false, isError: false, searching: false, onSearch: h.onSearch, refetch: h.refetch });
  h.useDrivers.mockReturnValue({ data: DRIVERS, isLoading: false, isError: false, refetch: vi.fn() });
});

describe('ProcessContainerDialog — véhicules proposés', () => {
  it('asks the server for available vehicles only, once open', () => {
    renderDialog();

    expect(h.useVehicleSearch).toHaveBeenCalledWith({ enabled: true, filters: { status: 'disponible' } });
    expect(h.useDrivers).toHaveBeenCalledWith({ enabled: true });
  });

  it('offers no lone trailer, and no porteur for a container over 20 feet, and says why', async () => {
    const { dialog } = renderDialog(CONTAINER_40);

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));

    expect(optionTexts(dialog)).toEqual(['TRSRLT0004Tracteur + semi-remorque · semi-remorque SRCE0122 · Jean Mbarga']);
    expect(dialog).toHaveTextContent('pas de camion porteur pour un 40HC (20 pieds au plus)');
  });

  it('offers the porteur for a 20-foot container', async () => {
    const { dialog } = renderDialog(CONTAINER_20);

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));

    expect(optionTexts(dialog)).toEqual([
      'TRSRLT0004Tracteur + semi-remorque · semi-remorque SRCE0122 · Jean Mbarga',
      'CMSRLT0005Camion porteur · sans chauffeur',
    ]);
  });
});

describe('ProcessContainerDialog — envoi', () => {
  it('proposes the driver of the chosen vehicle, then sends both with what the stats need', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /TRSRLT0004/ }));

    expect(within(dialog).getByRole('combobox', { name: /Chauffeur/ })).toHaveValue('Jean Mbarga');
    expect(dialog).toHaveTextContent('Chauffeur du véhicule TRSRLT0004, proposé par défaut.');
    expect(dialog).toHaveTextContent('La mission de TRSRLT0004 commence');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

    expect(h.mutate).toHaveBeenCalledWith(
      { id: 501, data: { vehicle_id: 4, driver_id: 12 }, bookingId: '103', type: '40HC', inlineError: true },
      expect.any(Object)
    );
  });

  it('keeps a driver chosen by hand, and never offers an inactive one', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Chauffeur/ }));
    expect(optionTexts(dialog).map((text) => text.split(/Conduit|Sans/)[0])).toEqual(['Jean Mbarga', 'Awa Ndiaye']);
    await userEvent.click(within(dialog).getByRole('option', { name: /Awa Ndiaye/ }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /TRSRLT0004/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

    expect(h.mutate.mock.calls[0][0].data).toEqual({ vehicle_id: 4, driver_id: 13 });
  });

  it('processes without vehicle nor driver, and closes on success', async () => {
    h.mutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { dialog, onClose } = renderDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

    expect(h.mutate.mock.calls[0][0].data).toEqual({});
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the refusal of the server in the dialog and reloads the vehicles', async () => {
    h.mutate.mockImplementation((_variables, { onError }) =>
      onError(Object.assign(new Error('Le véhicule TRSRLT0004 vient de partir en mission : actualisez la page, puis choisissez-en un autre.'), { status: 409 }))
    );
    const { dialog, onClose } = renderDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Marquer traité' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Le véhicule TRSRLT0004 vient de partir en mission');
    expect(h.refetch).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('still processes when the vehicles cannot be loaded', async () => {
    h.useVehicleSearch.mockReturnValue({ vehicles: [], total: 0, isLoading: false, isError: true, searching: false, onSearch: h.onSearch, refetch: h.refetch });
    const { dialog } = renderDialog();

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toBeDisabled();
    expect(dialog).toHaveTextContent('vous pouvez traiter le conteneur sans véhicule');
    expect(within(dialog).getByRole('button', { name: 'Marquer traité' })).toBeEnabled();
  });
});
