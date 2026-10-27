import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssignVehicleDialog from '../AssignVehicleDialog';

const h = vi.hoisted(() => ({
  useFreeVehicles: vi.fn(),
  refetchVehicles: vi.fn(),
  onSearch: vi.fn(),
  useAssignVehicle: vi.fn(),
  useUnassignVehicle: vi.fn(),
  assignMutate: vi.fn(),
  unassignMutate: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useVehicles', () => ({ useFreeVehicles: h.useFreeVehicles }));
vi.mock('../../hooks/useDrivers', () => ({ useAssignVehicle: h.useAssignVehicle, useUnassignVehicle: h.useUnassignVehicle }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const VEHICLES = [
  { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible', brand: 'Mercedes', model: 'Actros' },
  { id: 8, plate_number: 'CMSRNO0006', type: 'PORTEUR', status: 'maintenance', brand: null, model: null },
  // Ancienne remorque seule : elle se rattache à son tracteur, elle ne se conduit pas.
  { id: 9, plate_number: 'RMSRNO0009', type: 'REMORQUE', status: 'disponible', brand: null, model: null },
];

const FREE_DRIVER = { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', status: 'actif', permit_category: 'E', vehicle: null };
const DRIVING_DRIVER = { ...FREE_DRIVER, vehicle: { id: 3, plate_number: 'CMSRLT0001', type: 'PORTEUR', status: 'disponible' } };

function mockVehicles(overrides = {}) {
  h.useFreeVehicles.mockReturnValue({
    vehicles: VEHICLES,
    total: VEHICLES.length,
    isLoading: false,
    isError: false,
    searching: false,
    refetch: h.refetchVehicles,
    onSearch: h.onSearch,
    ...overrides,
  });
}

function renderDialog(driver = FREE_DRIVER, onClose = vi.fn()) {
  render(<AssignVehicleDialog open driver={driver} onClose={onClose} />);
  return { onClose, dialog: screen.getByRole('dialog') };
}

const vehicleField = () => screen.getByRole('combobox', { name: /véhicule/i });

beforeEach(() => {
  vi.clearAllMocks();
  mockVehicles();
  h.useAssignVehicle.mockReturnValue({ mutate: h.assignMutate, isPending: false });
  h.useUnassignVehicle.mockReturnValue({ mutate: h.unassignMutate, isPending: false });
});

describe('AssignVehicleDialog — affectation', () => {
  it('names the driver, says he has no vehicle and focuses the vehicle search', () => {
    const { dialog } = renderDialog();

    expect(dialog).toHaveAccessibleName('Véhicule de Jean Mbarga');
    expect(within(dialog).getByText("Aucun véhicule affecté pour l'instant.")).toBeInTheDocument();
    expect(vehicleField()).toHaveFocus();
    // Les véhicules libres ne se chargent qu'à l'ouverture.
    expect(h.useFreeVehicles).toHaveBeenCalledWith({ enabled: true });
  });

  it('offers the free vehicles with their type, make and status, never a lone former trailer', async () => {
    renderDialog();

    await userEvent.click(vehicleField());

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'TRSRLT0018Tracteur + semi-remorque · Mercedes Actros · Disponible',
      'CMSRNO0006Camion porteur · En maintenance',
    ]);
  });

  it('only offers the vehicles the permit allows, and says which ones are left out', async () => {
    renderDialog({ ...FREE_DRIVER, permit_category: 'C' });

    await userEvent.click(vehicleField());

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['CMSRNO0006Camion porteur · En maintenance']);
    expect(screen.getByText('Permis de catégorie C : les tracteurs + semi-remorques (catégorie E) ne sont pas proposés.')).toBeInTheDocument();
  });

  it('asks to complete a record without permit category before any assignment', () => {
    const { dialog } = renderDialog({ ...FREE_DRIVER, permit_category: null });

    expect(within(dialog).getByText("La catégorie du permis de ce chauffeur n'est pas renseignée : complétez sa fiche avant de lui affecter un véhicule.")).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('refuses a driver out of service before trying, naming the reason', () => {
    const { dialog } = renderDialog({ ...FREE_DRIVER, status: 'inactif', status_reason: 'permis_expire' });

    expect(within(dialog).getByText("Le permis de ce chauffeur a expiré : il est hors service jusqu'à son renouvellement.")).toBeInTheDocument();
  });

  it('searches vehicles on the server as the user types', async () => {
    renderDialog();

    await userEvent.type(vehicleField(), 'RMS');

    expect(h.onSearch).toHaveBeenLastCalledWith('RMS');
  });

  it('refuses to send without a vehicle', async () => {
    renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(h.assignMutate).not.toHaveBeenCalled();
    expect(screen.getByText('Choisissez un véhicule dans la liste.')).toBeInTheDocument();
    expect(vehicleField()).toHaveFocus();
  });

  it('assigns the chosen vehicle with the note, announces it and closes', async () => {
    h.assignMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { onClose } = renderDialog();

    await userEvent.click(vehicleField());
    await userEvent.click(screen.getByRole('option', { name: /TRSRLT0018/ }));
    await userEvent.type(screen.getByLabelText(/Note/), '  Relève de nuit ');
    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(h.assignMutate).toHaveBeenCalledWith({ id: 12, vehicleId: 7, reason: 'Relève de nuit' }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Jean Mbarga affecté au véhicule TRSRLT0018.');
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the server refusal in the dialog and reloads the vehicles', async () => {
    h.assignMutate.mockImplementation((_variables, { onError }) =>
      onError(Object.assign(new Error('Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba.'), { status: 409 }))
    );
    const { onClose } = renderDialog();

    await userEvent.click(vehicleField());
    await userEvent.click(screen.getByRole('option', { name: /TRSRLT0018/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba.');
    expect(h.refetchVehicles).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not reload the vehicles for an unrelated failure', async () => {
    h.assignMutate.mockImplementation((_variables, { onError }) => onError(new Error('Impossible de joindre le serveur.')));
    renderDialog();

    await userEvent.click(vehicleField());
    await userEvent.click(screen.getByRole('option', { name: /TRSRLT0018/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de joindre le serveur.');
    expect(h.refetchVehicles).not.toHaveBeenCalled();
  });

  it('explains when every vehicle already has a driver', () => {
    mockVehicles({ vehicles: [], total: 0 });
    renderDialog();

    expect(
      screen.getByText('Tous les véhicules ont déjà un chauffeur : retirez-en un depuis la fiche du véhicule pour le libérer.')
    ).toBeInTheDocument();
  });

  it('says when only the first results are listed', () => {
    mockVehicles({ total: 120 });
    renderDialog();

    expect(screen.getByText(/Les 3 premiers véhicules libres sont listés \(120 au total\)/)).toBeInTheDocument();
  });

  it('offers to retry when the vehicles cannot be loaded', async () => {
    mockVehicles({ vehicles: [], isError: true });
    renderDialog();

    expect(screen.getByRole('button', { name: 'Affecter' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(h.refetchVehicles).toHaveBeenCalled();
  });

  it('freezes the buttons while the request is running', () => {
    h.useAssignVehicle.mockReturnValue({ mutate: h.assignMutate, isPending: true });
    renderDialog();

    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
  });

  it('closes on cancel', async () => {
    const { onClose } = renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    expect(onClose).toHaveBeenCalled();
  });
});

describe('AssignVehicleDialog — retrait', () => {
  it('shows the current vehicle and only offers to remove it, never loading the free list', () => {
    const { dialog } = renderDialog(DRIVING_DRIVER);

    expect(within(dialog).getByText('Véhicule actuel')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('CMSRLT0001');
    expect(dialog).toHaveTextContent('Camion porteur · Disponible');
    expect(dialog).toHaveTextContent("Pour lui en affecter un autre, retirez d'abord celui-ci");
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(h.useFreeVehicles).toHaveBeenCalledWith({ enabled: false });
  });

  it('puts the focus on the note, not on the destructive button', () => {
    renderDialog(DRIVING_DRIVER);

    expect(screen.getByLabelText(/Note/)).toHaveFocus();
  });

  it('removes the vehicle with the note, announces it and closes', async () => {
    h.unassignMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { onClose } = renderDialog(DRIVING_DRIVER);

    await userEvent.type(screen.getByLabelText(/Note/), 'Fin de contrat');
    await userEvent.click(screen.getByRole('button', { name: 'Retirer le véhicule' }));

    expect(h.unassignMutate).toHaveBeenCalledWith({ id: 12, reason: 'Fin de contrat' }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Jean Mbarga retiré du véhicule CMSRLT0001.');
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the server refusal', async () => {
    h.unassignMutate.mockImplementation((_variables, { onError }) =>
      onError(Object.assign(new Error('Le véhicule CMSRLT0001 est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission.'), { status: 409 }))
    );
    renderDialog(DRIVING_DRIVER);

    await userEvent.click(screen.getByRole('button', { name: 'Retirer le véhicule' }));

    expect(screen.getByRole('alert')).toHaveTextContent('est en mission');
  });

  it('explains instead of offering a removal while the vehicle is on a mission', async () => {
    const { dialog, onClose } = renderDialog({ ...DRIVING_DRIVER, vehicle: { ...DRIVING_DRIVER.vehicle, status: 'en_mission' } });

    expect(dialog).toHaveTextContent('Le véhicule CMSRLT0001 est en mission : son chauffeur ne peut pas changer avant la fin de la mission.');
    expect(screen.queryByRole('button', { name: 'Retirer le véhicule' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fermer' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('AssignVehicleDialog — chauffeur hors service', () => {
  it('explains why no vehicle can be assigned, without any form', () => {
    const { dialog } = renderDialog({ ...FREE_DRIVER, status: 'inactif', status_reason: 'conge' });

    expect(dialog).toHaveTextContent('Ce chauffeur est hors service (Congé) : remettez-le en service avant de lui affecter un véhicule.');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Affecter' })).not.toBeInTheDocument();
    expect(h.useFreeVehicles).toHaveBeenCalledWith({ enabled: false });
  });
});

describe('AssignVehicleDialog — fermée', () => {
  it('renders nothing without a driver or when closed', () => {
    const { rerender } = render(<AssignVehicleDialog open driver={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(<AssignVehicleDialog open={false} driver={FREE_DRIVER} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(h.useFreeVehicles).toHaveBeenLastCalledWith({ enabled: false });
  });
});
