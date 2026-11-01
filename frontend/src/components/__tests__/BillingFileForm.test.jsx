import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import BillingFileForm, { EMPTY_FILE, fileToValues } from '../billing/BillingFileForm';

const { useBooking, getContainers } = vi.hoisted(() => ({ useBooking: vi.fn(), getContainers: vi.fn() }));

vi.mock('../../hooks/useBookings', () => ({ useBooking }));
vi.mock('../../services/containerService', () => ({ getContainers }));
// Sélecteurs simplifiés : leur recherche côté serveur a ses propres tests.
vi.mock('../ClientSelect', () => ({
  default: ({ value, onChange, error, hint }) => (
    <label>
      Client
      <select aria-label="Client" value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">—</option>
        <option value="7">KREW</option>
        <option value="8">SOCAMAR</option>
      </select>
      {hint && <span>{hint}</span>}
      {error && <span role="alert">{error}</span>}
    </label>
  ),
}));
vi.mock('../BookingSelect', () => ({
  default: ({ value, onChange }) => (
    <select aria-label="Booking" value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">—</option>
      <option value="9">ZU1400003</option>
    </select>
  ),
}));

function renderForm(props = {}) {
  const save = vi.fn(async (payload) => ({ id: 4, number: 'DEB2600004', ...payload }));
  const onSaved = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BillingFileForm mode="create" title="Nouveau dossier" description="" breadcrumb={[{ label: 'Dossiers' }]} save={save} onSaved={onSaved} onLeave={vi.fn()} {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { save, onSaved };
}

beforeEach(() => {
  vi.clearAllMocks();
  useBooking.mockImplementation((id) => ({ data: id ? { id, client_id: 7 } : undefined }));
  getContainers.mockResolvedValue({
    containers: [
      { id: 5, container_number: 'MSCU1234565', type: '40HC' },
      { id: 6, container_number: 'MSCU7654321', type: '20' },
    ],
  });
});

describe('BillingFileForm — création', () => {
  it('requires the client, in French, without calling the API', async () => {
    const { save } = renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }));

    expect(screen.getAllByText('Le client est requis.').length).toBeGreaterThan(0);
    expect(save).not.toHaveBeenCalled();
  });

  it('takes the client of the booking, offers its containers and sends the ticked ones', async () => {
    const { save, onSaved } = renderForm();
    expect(screen.getByText('Choisissez d’abord un booking pour rattacher ses conteneurs.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Booking'), '9');
    expect(screen.getByLabelText('Client')).toHaveValue('7');
    expect(screen.getByText('Client du booking : un dossier rattaché à un booking est à son nom.')).toBeInTheDocument();
    expect(getContainers).toHaveBeenCalledWith({ booking_id: 9, limit: 100 });

    await userEvent.click(await screen.findByRole('checkbox', { name: /MSCU1234565/ }));
    expect(screen.getByText('1 conteneur coché')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Ancien n° (Excel)'), ' deb2500558 ');
    await userEvent.type(screen.getByLabelText('N° de BL'), 'medu1234567');
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }));

    expect(save).toHaveBeenCalledWith({ client_id: 7, booking_id: 9, container_ids: [5], legacy_ref: 'DEB2500558', bl_number: 'MEDU1234567' });
    expect(onSaved).toHaveBeenCalled();
  });

  it('replaces a client chosen before the booking by the client of the booking', async () => {
    renderForm();
    await userEvent.selectOptions(screen.getByLabelText('Client'), '8');
    await userEvent.selectOptions(screen.getByLabelText('Booking'), '9');

    expect(screen.getByLabelText('Client')).toHaveValue('7');
  });

  it('refuses another client than the client of the booking, without calling the API', async () => {
    const { save } = renderForm();
    await userEvent.selectOptions(screen.getByLabelText('Booking'), '9');
    await userEvent.selectOptions(screen.getByLabelText('Client'), '8');
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }));

    expect(screen.getAllByText('Choisissez le client du booking : un dossier rattaché à un booking est à son nom.').length).toBeGreaterThan(0);
    expect(save).not.toHaveBeenCalled();
  });

  it('shows the refusal of the server about the client of the booking under the client field', async () => {
    const { save } = renderForm({ defaultValues: { ...EMPTY_FILE, client_id: 7 } });
    save.mockRejectedValue(new Error('Le dossier doit être au nom du client du booking ZU1400003.'));
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }));

    const client = screen.getByLabelText('Client').closest('label');
    expect(await within(client).findByRole('alert')).toHaveTextContent('Le dossier doit être au nom du client du booking ZU1400003.');
  });

  it('refuses a taxable value that is not a whole amount', async () => {
    const { save } = renderForm({ defaultValues: { ...EMPTY_FILE, client_id: 7 } });
    await userEvent.type(screen.getByLabelText('Valeur imposable (FCFA)'), '12,5');
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir le dossier' }));

    expect(screen.getAllByText('Saisissez un montant entier en FCFA (jusqu’à 1 000 milliards).').length).toBeGreaterThan(0);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('BillingFileForm — modification', () => {
  const FILE = { client_id: 7, booking_id: 9, containers: [{ id: 5 }], vessel: 'MSC ANNA', taxable_value: 1500000, legacy_ref: null };

  it('sends only the changed fields; an emptied text becomes null', async () => {
    const { save } = renderForm({ mode: 'edit', defaultValues: fileToValues(FILE) });
    await userEvent.clear(screen.getByLabelText('Navire'));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(save).toHaveBeenCalledWith({ vessel: null });
  });

  it('keeps the attached containers ticked', async () => {
    renderForm({ mode: 'edit', defaultValues: fileToValues(FILE) });
    expect(await screen.findByRole('checkbox', { name: /MSCU1234565/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /MSCU7654321/ })).not.toBeChecked();
  });
});
