import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AssignDriverDialog from '../AssignDriverDialog';

const { useDrivers, refetchDrivers, useAssignDriver, useUnassignDriver, assignMutate, unassignMutate, showToast } = vi.hoisted(() => ({
  useDrivers: vi.fn(),
  refetchDrivers: vi.fn(),
  useAssignDriver: vi.fn(),
  useUnassignDriver: vi.fn(),
  assignMutate: vi.fn(),
  unassignMutate: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers }));
vi.mock('../../hooks/useVehicles', () => ({ useAssignDriver, useUnassignDriver }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const DRIVERS = [
  { id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122', vehicle_id: null, vehicle_plate: null },
  { id: 13, first_name: 'Awa', last_name: 'Ndiaye', phone: null, vehicle_id: null, vehicle_plate: null },
  { id: 14, first_name: 'Paul', last_name: 'Ngono', phone: '+237677001122', vehicle_id: 3, vehicle_plate: 'CMSRLT0001' },
  { id: 15, first_name: 'Blaise', last_name: 'Fotso', phone: '+237655001122', vehicle_id: 7, vehicle_plate: 'TRSRLT0018' },
];

const FREE_VEHICLE = { id: 7, plate_number: 'TRSRLT0018', status: 'disponible', driver_id: null, driver: null };
const DRIVEN_VEHICLE = {
  ...FREE_VEHICLE,
  driver_id: 15,
  driver: { id: 15, full_name: 'Blaise Fotso', phone: '+237655001122' },
};

function renderDialog(vehicle = FREE_VEHICLE, onClose = vi.fn()) {
  render(<AssignDriverDialog open vehicle={vehicle} onClose={onClose} />);
  return { onClose, dialog: screen.getByRole('dialog') };
}

const driverField = () => screen.getByRole('combobox', { name: /chauffeur/i });

beforeEach(() => {
  vi.clearAllMocks();
  useDrivers.mockReturnValue({ data: DRIVERS, isLoading: false, isError: false, refetch: refetchDrivers });
  useAssignDriver.mockReturnValue({ mutate: assignMutate, isPending: false });
  useUnassignDriver.mockReturnValue({ mutate: unassignMutate, isPending: false });
});

describe('AssignDriverDialog — affectation', () => {
  it('names the vehicle, says it has no driver and focuses the driver search', () => {
    const { dialog } = renderDialog();

    expect(dialog).toHaveAccessibleName('Chauffeur du véhicule TRSRLT0018');
    expect(within(dialog).getByText('Aucun chauffeur affecté pour l’instant.')).toBeInTheDocument();
    expect(driverField()).toHaveFocus();
    // Les chauffeurs ne se chargent qu'à l'ouverture.
    expect(useDrivers).toHaveBeenCalledWith({ enabled: true });
  });

  it('only offers free drivers and says how many are already taken', async () => {
    renderDialog();

    await userEvent.click(driverField());
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Jean Mbarga+237 6 99 00 11 22', 'Awa NdiayeSans téléphone']);
    // Paul Ngono conduit un autre véhicule ; Blaise Fotso est rattaché à celui-ci : seul le premier compte.
    expect(screen.getByText("1 chauffeur déjà affecté à un autre véhicule n'est pas proposé.")).toBeInTheDocument();
  });

  it('counts taken drivers in the plural', () => {
    useDrivers.mockReturnValue({
      data: [...DRIVERS, { id: 16, first_name: 'Eric', last_name: 'Tchana', phone: null, vehicle_id: 4, vehicle_plate: 'RMSRNO0006' }],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog();

    expect(screen.getByText('2 chauffeurs déjà affectés à un autre véhicule ne sont pas proposés.')).toBeInTheDocument();
  });

  it('requires a driver before sending', async () => {
    renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(assignMutate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Choisissez un chauffeur dans la liste.');
    expect(driverField()).toHaveFocus();
  });

  it('assigns the chosen driver with the note, confirms and closes', async () => {
    assignMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { onClose } = renderDialog();

    await userEvent.type(driverField(), 'mbar');
    await userEvent.click(screen.getByRole('option', { name: /Jean Mbarga/ }));
    await userEvent.type(screen.getByLabelText(/Note/), '  Relève de nuit ');
    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(assignMutate).toHaveBeenCalledWith({ id: 7, driverId: '12', reason: 'Relève de nuit' }, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Jean Mbarga affecté au véhicule TRSRLT0018.');
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the server refusal in the dialog and reloads the drivers', async () => {
    assignMutate.mockImplementation((_variables, { onError }) =>
      onError(Object.assign(new Error('Jean Mbarga conduit déjà le véhicule CMSRLT0001.'), { status: 409 }))
    );
    const { onClose } = renderDialog();

    await userEvent.click(driverField());
    await userEvent.click(screen.getByRole('option', { name: /Jean Mbarga/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Affecter' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Jean Mbarga conduit déjà le véhicule CMSRLT0001.');
    expect(refetchDrivers).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('explains when every driver is already taken', async () => {
    useDrivers.mockReturnValue({ data: DRIVERS.slice(2), isLoading: false, isError: false, refetch: refetchDrivers });
    renderDialog();

    expect(
      screen.getByText('Tous les chauffeurs conduisent déjà un véhicule : retirez-en un de son véhicule pour le libérer.')
    ).toBeInTheDocument();
  });

  it('never offers an inactive driver (the server refuses them)', async () => {
    useDrivers.mockReturnValue({
      data: [...DRIVERS.slice(0, 2), { id: 16, first_name: 'Eric', last_name: 'Tchana', phone: null, status: 'inactif', vehicle_id: null, vehicle_plate: null }],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog();

    await userEvent.click(driverField());

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Jean Mbarga+237 6 99 00 11 22', 'Awa NdiayeSans téléphone']);
    expect(screen.queryByRole('option', { name: /Eric Tchana/ })).not.toBeInTheDocument();
  });

  it('says so when only inactive drivers are left', () => {
    useDrivers.mockReturnValue({
      data: [{ id: 16, first_name: 'Eric', last_name: 'Tchana', phone: null, status: 'inactif', vehicle_id: null, vehicle_plate: null }],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog();

    expect(screen.getByText('Aucun chauffeur libre : les autres conduisent déjà un véhicule ou sont inactifs.')).toBeInTheDocument();
  });

  it('only offers the drivers whose permit allows the vehicle type, and says how many are left out', async () => {
    useDrivers.mockReturnValue({
      data: [
        { ...DRIVERS[0], permit_category: 'E' },
        { ...DRIVERS[1], permit_category: 'C' },
        { id: 16, first_name: 'Eric', last_name: 'Tchana', phone: null, permit_category: null, vehicle_id: null, vehicle_plate: null },
      ],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog({ ...FREE_VEHICLE, type: 'TRACTEUR_SEMI' });

    await userEvent.click(driverField());

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Jean Mbarga+237 6 99 00 11 22']);
    expect(
      screen.getByText('2 chauffeurs libres sans le permis exigé (catégorie E) ne sont pas proposés.')
    ).toBeInTheDocument();
  });

  it('accepts C, D and E for a rigid truck', async () => {
    useDrivers.mockReturnValue({
      data: [
        { ...DRIVERS[0], permit_category: 'D' },
        { ...DRIVERS[1], permit_category: 'B' },
      ],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog({ ...FREE_VEHICLE, type: 'PORTEUR' });

    await userEvent.click(driverField());

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Jean Mbarga+237 6 99 00 11 22']);
    expect(screen.getByText("1 chauffeur libre sans le permis exigé (catégorie C, D ou E) n'est pas proposé.")).toBeInTheDocument();
  });

  it('says so when no free driver holds the required permit', () => {
    useDrivers.mockReturnValue({
      data: [{ ...DRIVERS[0], permit_category: 'C' }],
      isLoading: false,
      isError: false,
      refetch: refetchDrivers,
    });
    renderDialog({ ...FREE_VEHICLE, type: 'TRACTEUR_SEMI' });

    expect(
      screen.getByText('Aucun chauffeur libre ne peut conduire ce véhicule : la catégorie E est exigée. Complétez ou mettez à jour le permis sur la fiche du chauffeur.')
    ).toBeInTheDocument();
  });

  it('offers to retry when the drivers cannot be loaded', async () => {
    useDrivers.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: refetchDrivers });
    renderDialog();

    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(refetchDrivers).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Affecter' })).toBeDisabled();
  });

  it('cannot be closed while sending', () => {
    useAssignDriver.mockReturnValue({ mutate: assignMutate, isPending: true });
    renderDialog();

    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
  });
});

describe('AssignDriverDialog — remplacement et retrait', () => {
  it('shows the current driver and offers to replace him', () => {
    renderDialog(DRIVEN_VEHICLE);

    expect(screen.getByText('Blaise Fotso')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+237 6 55 00 11 22' })).toHaveAttribute('href', 'tel:+237655001122');
    expect(screen.getByRole('combobox', { name: /Nouveau chauffeur/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remplacer le chauffeur' })).toBeInTheDocument();
  });

  it('removes the current driver after a confirmation step focused on « Retour »', async () => {
    unassignMutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    const { onClose } = renderDialog(DRIVEN_VEHICLE);

    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      "Le véhicule TRSRLT0018 n'aura plus de chauffeur. Le retrait est enregistré au journal d'audit."
    );

    await userEvent.click(screen.getByRole('button', { name: 'Retirer le chauffeur' }));

    expect(unassignMutate).toHaveBeenCalledWith({ id: 7, reason: undefined }, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Blaise Fotso retiré du véhicule TRSRLT0018.');
    expect(onClose).toHaveBeenCalled();
  });

  it('can go back from the removal step to the choice', async () => {
    renderDialog(DRIVEN_VEHICLE);

    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Retour' }));

    expect(screen.getByRole('combobox', { name: /Nouveau chauffeur/ })).toHaveFocus();
    expect(unassignMutate).not.toHaveBeenCalled();
  });

  it('says before trying that the driver of a vehicle on a mission cannot change', () => {
    renderDialog({ ...DRIVEN_VEHICLE, status: 'en_mission' });

    expect(
      screen.getByText('Ce véhicule est en mission : son chauffeur ne peut pas changer avant la fin de la mission.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retirer' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fermer' })).toHaveFocus();
  });
});
