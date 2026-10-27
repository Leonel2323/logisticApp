import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DriverStatusDialog from '../DriverStatusDialog';

const h = vi.hoisted(() => ({
  useDeactivateDriver: vi.fn(),
  useReactivateDriver: vi.fn(),
  deactivate: vi.fn(),
  reactivate: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrivers', () => ({ useDeactivateDriver: h.useDeactivateDriver, useReactivateDriver: h.useReactivateDriver }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));
vi.mock('../../utils/date', async (importOriginal) => ({ ...(await importOriginal()), todayInDouala: () => '2026-10-14' }));

const ACTIVE = {
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  full_name: 'Jean Mbarga',
  status: 'actif',
  status_reason: null,
  permit_expiry: '2027-06-30',
  permit_status: 'valid',
  vehicle: null,
};
const DRIVING = { ...ACTIVE, vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } };
const ON_LEAVE = {
  ...ACTIVE,
  status: 'inactif',
  status_reason: 'conge',
  status_note: 'Congé annuel',
  status_until: '2026-11-02',
  status_changed_at: '2026-10-10T08:00:00.000Z',
  status_changed_by_name: 'Bruno Sup',
};

function renderDialog(props) {
  const onClose = vi.fn();
  const onRenewPermit = vi.fn();
  render(<DriverStatusDialog open driver={ACTIVE} mode="deactivate" onClose={onClose} onRenewPermit={onRenewPermit} {...props} />);
  return { onClose, onRenewPermit, dialog: screen.getByRole('dialog') };
}

const submit = (name = 'Mettre hors service') => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  h.useDeactivateDriver.mockReturnValue({ mutate: h.deactivate, isPending: false });
  h.useReactivateDriver.mockReturnValue({ mutate: h.reactivate, isPending: false });
});

describe('DriverStatusDialog — mise hors service', () => {
  it('names the driver and offers the six reasons, never the expired permit, focusing the first one', () => {
    const { dialog } = renderDialog();

    expect(dialog).toHaveAccessibleName('Mettre Jean Mbarga hors service');
    const group = within(dialog).getByRole('radiogroup', { name: /motif/i });
    expect(within(group).getAllByRole('radio').map((radio) => radio.closest('label').querySelector('span').textContent)).toEqual([
      'Congé',
      'Suspension',
      'Mise à pied',
      'Indisponibilité temporaire',
      'Accident',
      'Autre motif',
    ]);
    expect(within(dialog).queryByText('Permis expiré')).not.toBeInTheDocument();
    expect(within(group).getAllByRole('radio')[0]).toHaveFocus();
  });

  it('requires a reason before sending', async () => {
    renderDialog();

    await submit();

    expect(screen.getByText('Choisissez un motif.')).toBeInTheDocument();
    expect(h.deactivate).not.toHaveBeenCalled();
  });

  it('sends the reason, the details and the expected return, then confirms and closes', async () => {
    const { onClose } = renderDialog();
    h.deactivate.mockImplementation((_variables, { onSuccess }) => onSuccess({ ...ACTIVE, status: 'inactif' }));

    await userEvent.click(screen.getByRole('radio', { name: /congé/i }));
    await userEvent.type(screen.getByLabelText(/précision/i), '  Congé annuel ');
    await userEvent.type(screen.getByLabelText(/retour prévu/i), '2026-11-02');
    await submit();

    expect(h.deactivate).toHaveBeenCalledWith(
      { id: 4, data: { reason: 'conge', note: 'Congé annuel', until: '2026-11-02', release_vehicle: false } },
      expect.any(Object)
    );
    expect(h.showToast).toHaveBeenCalledWith('Jean Mbarga est hors service (Congé).');
    expect(onClose).toHaveBeenCalled();
  });

  it('requires the details of « Autre motif »', async () => {
    renderDialog();

    await userEvent.click(screen.getByRole('radio', { name: /autre motif/i }));
    expect(screen.getByLabelText(/précision/i)).toBeRequired();
    await userEvent.type(screen.getByLabelText(/précision/i), 'ab');
    await submit();

    expect(screen.getByText('Précisez le motif « Autre » (3 caractères au moins).')).toBeInTheDocument();
    expect(h.deactivate).not.toHaveBeenCalled();
  });

  it('refuses an expected return in the past', async () => {
    renderDialog();

    await userEvent.click(screen.getByRole('radio', { name: /accident/i }));
    await userEvent.type(screen.getByLabelText(/retour prévu/i), '2026-10-13');
    await submit();

    expect(screen.getByText('Le retour prévu ne peut pas être passé : à partir du 14/10/2026.')).toBeInTheDocument();
    expect(h.deactivate).not.toHaveBeenCalled();
  });

  it('asks to release the vehicle the driver drives, and sends it', async () => {
    renderDialog({ driver: DRIVING });
    h.deactivate.mockImplementation((_variables, { onSuccess }) => onSuccess({ ...DRIVING, status: 'inactif', previous_vehicle: { plate_number: 'TRSRLT0018' } }));

    await userEvent.click(screen.getByRole('radio', { name: /suspension/i }));
    await submit();
    expect(screen.getByText('Cochez cette case : un chauffeur hors service ne garde pas de véhicule.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: /retirer jean mbarga du véhicule TRSRLT0018/i }));
    await submit();

    expect(h.deactivate).toHaveBeenCalledWith({ id: 4, data: { reason: 'suspension', release_vehicle: true } }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Jean Mbarga est hors service (Suspension) et retiré du véhicule TRSRLT0018.');
  });

  it('cannot be done while the vehicle is on a mission: it says so and only offers to close', () => {
    const { dialog } = renderDialog({ driver: { ...DRIVING, vehicle: { ...DRIVING.vehicle, status: 'en_mission' } } });

    expect(within(dialog).getByText('En mission avec le véhicule TRSRLT0018 : terminez la mission avant de le mettre hors service.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Fermer' })).toHaveFocus();
  });

  it('shows the refusal of the server in the window', async () => {
    renderDialog();
    h.deactivate.mockImplementation((_variables, { onError }) => onError({ status: 409, message: "Jean Mbarga vient d'être affecté à un véhicule." }));

    await userEvent.click(screen.getByRole('radio', { name: /congé/i }));
    await submit();

    expect(screen.getByRole('alert')).toHaveTextContent("Jean Mbarga vient d'être affecté à un véhicule.");
  });

  it('changes the reason of a driver already out of service, starting from what was recorded', async () => {
    renderDialog({ driver: ON_LEAVE });
    h.deactivate.mockImplementation((_variables, { onSuccess }) => onSuccess(ON_LEAVE));

    expect(screen.getByRole('dialog')).toHaveAccessibleName("Modifier l'arrêt de Jean Mbarga");
    expect(screen.getByRole('radio', { name: /congé/i })).toBeChecked();
    expect(screen.getByLabelText(/précision/i)).toHaveValue('Congé annuel');
    expect(screen.getByLabelText(/retour prévu/i)).toHaveValue('2026-11-02');

    await submit('Enregistrer');

    expect(h.deactivate).toHaveBeenCalledWith({ id: 4, data: { reason: 'conge', note: 'Congé annuel', until: '2026-11-02', release_vehicle: false } }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Arrêt de Jean Mbarga mis à jour (Congé).');
  });
});

describe('DriverStatusDialog — remise en service', () => {
  it('recalls the reason, its author, its details and the expected return', () => {
    const { dialog } = renderDialog({ mode: 'reactivate', driver: ON_LEAVE });

    expect(dialog).toHaveAccessibleName('Remettre Jean Mbarga en service');
    expect(within(dialog).getByText('Congé')).toBeInTheDocument();
    expect(within(dialog).getByText('Congé annuel')).toBeInTheDocument();
    expect(within(dialog).getByText(/par Bruno Sup/)).toBeInTheDocument();
    expect(within(dialog).getByText(/02\/11\/2026/)).toBeInTheDocument();
  });

  it('puts the driver back in service and confirms', async () => {
    const { onClose } = renderDialog({ mode: 'reactivate', driver: ON_LEAVE });
    h.reactivate.mockImplementation((_variables, { onSuccess }) => onSuccess({ ...ON_LEAVE, status: 'actif' }));

    await submit('Remettre en service');

    expect(h.reactivate).toHaveBeenCalledWith({ id: 4 }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Jean Mbarga est de nouveau en service.');
    expect(onClose).toHaveBeenCalled();
  });

  it('asks to renew an expired permit first, and leads to it', async () => {
    const { onRenewPermit } = renderDialog({ mode: 'reactivate', driver: { ...ON_LEAVE, permit_expiry: '2026-10-01', permit_status: 'expired' } });

    expect(screen.getByText("Son permis a expiré le 01/10/2026 : enregistrez d'abord le permis renouvelé (Modifier).")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remettre en service' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Renouveler le permis' }));
    expect(onRenewPermit).toHaveBeenCalled();
  });
});
