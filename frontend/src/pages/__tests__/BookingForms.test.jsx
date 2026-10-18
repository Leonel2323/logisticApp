import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BookingNew from '../BookingNew';
import BookingEdit from '../BookingEdit';

// Hooks de données et toast simulés ; BookingForm, Combobox, ClientSelect,
// FormInput, ConfirmDialog… rendus pour de vrai.
const { useBooking, useCreateBooking, useUpdateBooking, useShippingCompanies, useClientSearch, createMutateAsync, updateMutateAsync, refetch, showToast, readDocument } =
  vi.hoisted(() => ({
    readDocument: vi.fn(),
    useBooking: vi.fn(),
    useCreateBooking: vi.fn(),
    useUpdateBooking: vi.fn(),
    useShippingCompanies: vi.fn(),
    useClientSearch: vi.fn(),
    createMutateAsync: vi.fn(),
    updateMutateAsync: vi.fn(),
    refetch: vi.fn(),
    showToast: vi.fn(),
  }));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
// Lecture d'un document : vraie mutation simulée (état d'attente et d'erreur compris).
function useReadBookingDocument() {
  const [state, setState] = useState({ isPending: false, isError: false, error: null });
  return {
    ...state,
    mutateAsync: async (file) => {
      setState({ isPending: true, isError: false, error: null });
      const result = await readDocument(file);
      // Une Error renvoyée par le double simule un refus du serveur.
      if (result instanceof Error) {
        setState({ isPending: false, isError: true, error: result });
        throw result;
      }
      setState({ isPending: false, isError: false, error: null });
      return result;
    },
  };
}

vi.mock('../../hooks/useBookings', () => ({ useBooking, useCreateBooking, useUpdateBooking, useShippingCompanies, useReadBookingDocument }));
vi.mock('../../hooks/useClientSearch', () => ({ useClientSearch }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const BOOKING = {
  id: 7,
  booking_number: 'BK9900001',
  shipping_company: 'MAERSK',
  client_id: 5,
  client_name: 'CLIENT ALPHA',
  start_date: '2026-04-01',
  end_date: '2026-04-15',
  planned_quantity: 12,
  attached_count: 3,
  status: 'en_cours',
};

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname}</p>;
}

function renderAt(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/bookings/new" element={<BookingNew />} />
        <Route path="/bookings/:id/edit" element={<BookingEdit />} />
        <Route path="/bookings/:id" element={<LocationDisplay />} />
        <Route path="/bookings" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const field = (name) => screen.getByLabelText(name);

// Création : le premier champ (numéro de booking) a le focus dès l'ouverture.
async function renderNew(entry = '/bookings/new') {
  renderAt(entry);
  await waitFor(() => expect(field(/^N° de booking/)).toHaveFocus());
}
const companyField = () => screen.getByRole('combobox', { name: 'Compagnie maritime' });
const clientField = () => screen.getByRole('combobox', { name: 'Client' });

async function chooseClient(user, label = 'CLIENT ALPHA') {
  await user.click(clientField());
  await user.click(screen.getByRole('option', { name: new RegExp(label) }));
}

// Tous les champs obligatoires d'une création (client déjà choisi par ?client_id=5).
async function fillNew(user, { number = 'zu1400003', company = 'MSC', planned = '12' } = {}) {
  await user.type(field(/^N° de booking/), number);
  await user.type(companyField(), company);
  await user.keyboard('{Enter}');
  await user.type(field(/^Date de début/), '2026-10-01');
  await user.type(field(/^Date de fin/), '2026-10-31');
  await user.type(field(/^Conteneurs prévus/), planned);
}

beforeEach(() => {
  vi.clearAllMocks();
  useCreateBooking.mockReturnValue({ mutateAsync: createMutateAsync });
  useUpdateBooking.mockReturnValue({ mutateAsync: updateMutateAsync });
  useShippingCompanies.mockReturnValue({ data: ['CMA CGM', 'MAERSK', 'MSC'] });
  useClientSearch.mockImplementation((selectedId) => ({
    options: [
      { value: '5', label: 'CLIENT ALPHA', hint: 'CLI0005' },
      { value: '6', label: 'CLIENT BETA', hint: 'CLI0006' },
    ],
    loading: false,
    onSearch: vi.fn(),
    selectedLabel: { 5: 'CLIENT ALPHA', 6: 'CLIENT BETA' }[selectedId] ?? null,
  }));
  useBooking.mockReturnValue({ data: BOOKING, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch });
  createMutateAsync.mockImplementation(async (data) => ({ id: 99, ...data }));
  updateMutateAsync.mockImplementation(async ({ data }) => ({ ...BOOKING, ...data }));
});

describe('BookingNew', () => {
  it('has the title, the number typed by the user (focused) and the computed-status notice', async () => {
    await renderNew();

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau booking' })).toBeInTheDocument();
    expect(screen.getByText(/il n’est jamais attribué automatiquement/)).toBeInTheDocument();
    expect(screen.getByText(/calculé automatiquement à partir des conteneurs/)).toBeInTheDocument();
    expect(field(/^N° de booking/)).toHaveValue('');
  });

  it('creates the booking with the typed number (upper-cased), the end date and the planned containers, then opens it', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^N° de booking/), ' zu1400003 ');
    await user.type(companyField(), 'mae');
    await user.keyboard('{Enter}');
    await chooseClient(user);
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.type(field(/^Date de fin/), '2026-10-31');
    await user.type(field(/^Conteneurs prévus/), '12');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(createMutateAsync).toHaveBeenCalledWith({
      booking_number: 'ZU1400003',
      shipping_company: 'MAERSK',
      client_id: 5,
      start_date: '2026-10-01',
      end_date: '2026-10-31',
      planned_quantity: 12,
    });
    expect(showToast).toHaveBeenCalledWith('Booking « ZU1400003 » créé.');
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/99');
  });

  it('accepts a new shipping company typed in the combobox', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(companyField(), 'ONE Line');
    await user.click(screen.getByRole('option', { name: 'Utiliser « ONE Line »' }));

    expect(companyField()).toHaveValue('ONE Line');
  });

  it('pre-selects the client given in the URL (from a client page)', () => {
    renderAt('/bookings/new?client_id=6');

    expect(clientField()).toHaveValue('CLIENT BETA');
  });

  it('opens pre-filled with what was read in an imported PDF, saying where it comes from', () => {
    renderAt({
      pathname: '/bookings/new',
      state: {
        prefill: { booking_number: 'ZU1425001', shipping_company: 'MAERSK', client_id: 6, start_date: '2026-10-01', planned_quantity: 6, unknown: 'ignoré' },
        prefillSource: 'confirmation.pdf',
      },
    });

    expect(screen.getByText('Valeurs lues dans « confirmation.pdf » : vérifiez-les et complétez les champs vides, puis créez le booking.')).toBeInTheDocument();
    expect(field(/^N° de booking/)).toHaveValue('ZU1425001');
    expect(companyField()).toHaveValue('MAERSK');
    expect(clientField()).toHaveValue('CLIENT BETA');
    expect(field(/^Conteneurs prévus/)).toHaveValue(6);
    expect(field(/^Date de fin/)).toHaveValue('');
  });

  it('requires the end date and the planned containers to validate, and suggests a draft instead', async () => {
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await user.type(field(/^N° de booking/), 'ZU1400003');
    await user.type(companyField(), 'MSC');
    await user.keyboard('{Enter}');
    await user.type(field(/^Date de début/), '2026-10-01');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    const summary = screen.getByRole('alert', { name: '2 champs sont à corriger' });
    expect(within(summary).getByRole('link', { name: 'Date de fin' })).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'Conteneurs prévus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer le brouillon' })).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('lists every missing required field in a focused summary', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    const summary = screen.getByRole('alert', { name: '6 champs sont à corriger' });
    await waitFor(() => expect(summary).toHaveFocus());
    ['N° de booking', 'Compagnie maritime', 'Client', 'Date de début', 'Date de fin', 'Conteneurs prévus'].forEach((name) =>
      expect(within(summary).getByRole('link', { name })).toBeInTheDocument()
    );
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('checks the number format as soon as it is left', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^N° de booking/), 'BK 0001');
    await user.tab();

    expect(screen.getByText('Le numéro de booking ne peut contenir que des lettres, des chiffres, « - » et « / ».')).toBeInTheDocument();
  });

  it('bounds the planned containers (whole number from 1 to 9999)', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^Conteneurs prévus/), '0');
    await user.tab();

    expect(screen.getByText('Le nombre de conteneurs prévus doit être compris entre 1 et 9999.')).toBeInTheDocument();
  });

  it('refuses an end date before the start date', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^Date de début/), '2026-10-10');
    await user.type(field(/^Date de fin/), '2026-10-01');
    await user.tab();

    expect(screen.getByText('La date de fin doit être postérieure ou égale à la date de début.')).toBeInTheDocument();
  });

  it('clears the end date error when the start date is moved back (linked fields)', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.type(field(/^Date de début/), '2026-10-10');
    await user.type(field(/^Date de fin/), '2026-10-01');
    await user.tab();
    expect(screen.getByText('La date de fin doit être postérieure ou égale à la date de début.')).toBeInTheDocument();

    await user.clear(field(/^Date de début/));
    await user.type(field(/^Date de début/), '2026-09-01');
    await user.tab();

    expect(screen.queryByText('La date de fin doit être postérieure ou égale à la date de début.')).not.toBeInTheDocument();
  });

  it('shows an unknown client refused by the server under the Client field', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error("Le client #5 n'existe pas."), { status: 404 }));
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await fillNew(user);
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(await screen.findByText("Le client #5 n'existe pas.", { selector: '#client_id-error' })).toBeInTheDocument();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('shows a number already used (409) under the number field', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error('Le numéro de booking "ZU1400003" est déjà utilisé.'), { status: 409 }));
    const user = userEvent.setup();
    await renderNew('/bookings/new?client_id=5');

    await fillNew(user);
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(await screen.findByText('Le numéro de booking "ZU1400003" est déjà utilisé.', { selector: '#booking_number-error' })).toBeInTheDocument();
    await waitFor(() => expect(field(/^N° de booking/)).toHaveFocus());
  });
});

describe('BookingNew — import d’un document (Excel ou PDF généré)', () => {
  const XLSX = new File(['xlsx'], 'GESTION DES BOOKING.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const READ = {
    source: 'excel',
    file: 'GESTION DES BOOKING.xlsx',
    fields: { booking_number: 'ZU1400003', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01', planned_quantity: 12 },
    client: { id: 5, name: 'CLIENT ALPHA', code: 'CLI0005', sure: true },
    missing: [{ field: 'end_date', label: 'Date de fin' }],
    warnings: ['Le fichier contient 2 bookings : seul « ZU1400003 » est repris. Pour tous les enregistrer, utilisez la page Import de fichiers.'],
    existing_booking: null,
    containers_listed: 2,
  };

  beforeEach(() => readDocument.mockResolvedValue(READ));

  it('fills the empty fields, marks them « to check », and lists what is still missing', async () => {
    const user = userEvent.setup();
    await renderNew();

    await user.upload(document.querySelector('input[type="file"]'), XLSX);

    expect(readDocument).toHaveBeenCalledWith(XLSX);
    expect(await screen.findByText(/Lu dans « GESTION DES BOOKING\.xlsx » : 5 champs pré-remplis, à vérifier\./)).toBeInTheDocument();
    expect(field(/^N° de booking/)).toHaveValue('ZU1400003');
    expect(companyField()).toHaveValue('MAERSK');
    expect(clientField()).toHaveValue('CLIENT ALPHA');
    expect(field(/^Date de début/)).toHaveValue('2026-10-01');
    expect(field(/^Conteneurs prévus/)).toHaveValue(12);
    expect(screen.getAllByText('Repris du document : vérifiez cette valeur.')).toHaveLength(5);
    expect(screen.getByText(READ.warnings[0])).toBeInTheDocument();

    // À compléter : un lien vers le champ.
    await user.click(screen.getByRole('button', { name: 'Date de fin' }));
    expect(field(/^Date de fin/)).toHaveFocus();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('never overwrites what the user already typed, and says what the document indicates', async () => {
    const user = userEvent.setup();
    await renderNew();
    await user.type(field(/^N° de booking/), 'MSKU999');

    await user.upload(document.querySelector('input[type="file"]'), XLSX);

    await screen.findByText(/Votre saisie est conservée/);
    expect(field(/^N° de booking/)).toHaveValue('MSKU999');
    expect(screen.getByText('N° de booking — le document indique « ZU1400003 ».')).toBeInTheDocument();
  });

  it('removes « to check » once the user changes the value', async () => {
    const user = userEvent.setup();
    await renderNew();
    await user.upload(document.querySelector('input[type="file"]'), XLSX);
    await screen.findByText(/5 champs pré-remplis/);

    await user.clear(field(/^Conteneurs prévus/));
    await user.type(field(/^Conteneurs prévus/), '14');

    expect(screen.getAllByText('Repris du document : vérifiez cette valeur.')).toHaveLength(4);
  });

  it('creates the booking with the imported values once completed', async () => {
    const user = userEvent.setup();
    await renderNew();
    await user.upload(document.querySelector('input[type="file"]'), XLSX);
    await screen.findByText(/5 champs pré-remplis/);

    await user.type(field(/^Date de fin/), '2026-10-31');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(createMutateAsync).toHaveBeenCalledWith({
      booking_number: 'ZU1400003',
      shipping_company: 'MAERSK',
      client_id: 5,
      start_date: '2026-10-01',
      end_date: '2026-10-31',
      planned_quantity: 12,
    });
  });

  it('shows why a document cannot be read (scanned PDF), keeping the form intact', async () => {
    // Refus du serveur, levé par le double du hook (une Error renvoyée par readDocument).
    readDocument.mockResolvedValue(new Error('Ce PDF ne contient pas de texte lisible (document scanné ou photo) : saisissez les informations à la main.'));
    const user = userEvent.setup();
    await renderNew();
    await user.type(field(/^N° de booking/), 'MSKU999');

    await user.upload(document.querySelector('input[type="file"]'), new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ce PDF ne contient pas de texte lisible (document scanné ou photo)');
    expect(field(/^N° de booking/)).toHaveValue('MSKU999');
  });

  it('is offered on creation only', () => {
    renderAt('/bookings/7/edit');

    expect(screen.queryByRole('button', { name: 'Choisir un document' })).not.toBeInTheDocument();
  });
});

describe('BookingEdit', () => {
  it('pre-fills the form with the booking', () => {
    renderAt('/bookings/7/edit');

    expect(useBooking).toHaveBeenCalledWith('7');
    expect(screen.getByRole('heading', { level: 1, name: 'Modifier BK9900001' })).toBeInTheDocument();
    // Numéro corrigeable (erreur de saisie), quantité prévue reprise.
    expect(field(/^N° de booking/)).toHaveValue('BK9900001');
    expect(screen.getByText('Ne le modifiez que pour corriger une erreur de saisie.')).toBeInTheDocument();
    expect(field(/^Conteneurs prévus/)).toHaveValue(12);
    expect(screen.getByText('3 conteneurs déjà rattachés.')).toBeInTheDocument();
    // Pas de brouillon en modification : l'aide de la date de fin n'en propose pas.
    expect(screen.getByText('Obligatoire : une date de fin ne peut pas être effacée.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enregistrer le brouillon' })).not.toBeInTheDocument();
    expect(companyField()).toHaveValue('MAERSK');
    expect(clientField()).toHaveValue('CLIENT ALPHA');
    expect(field(/^Date de début/)).toHaveValue('2026-04-01');
    expect(field(/^Date de fin/)).toHaveValue('2026-04-15');
  });

  it('sends only the end date when it is the only change, then returns to the booking', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.clear(field(/^Date de fin/));
    await user.type(field(/^Date de fin/), '2026-04-30');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { end_date: '2026-04-30' } });
    expect(showToast).toHaveBeenCalledWith('Booking « BK9900001 » modifié.');
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/7');
  });

  it('never erases the end date (required to validate a booking)', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.clear(field(/^Date de fin/));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(screen.getByText('La date de fin est requise.', { selector: '#end_date-error' })).toBeInTheDocument();
    expect(updateMutateAsync).not.toHaveBeenCalled();
  });

  it('changes only the planned containers, and warns below the attached ones without detaching any', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.clear(field(/^Conteneurs prévus/));
    await user.type(field(/^Conteneurs prévus/), '2');
    expect(screen.getByRole('status')).toHaveTextContent('Moins que les 3 conteneurs déjà rattachés : l’écart sera signalé sur la fiche, aucun conteneur ne sera détaché.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { planned_quantity: 2 } });
  });

  it('asks the planned containers of an older booking before saving any change', async () => {
    useBooking.mockReturnValue({ data: { ...BOOKING, planned_quantity: null }, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch });
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    expect(field(/^Conteneurs prévus/)).toHaveValue(null);
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(screen.getByText('Le nombre de conteneurs prévus est requis.', { selector: '#planned_quantity-error' })).toBeInTheDocument();
    expect(updateMutateAsync).not.toHaveBeenCalled();
  });

  it('changes the client', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await chooseClient(user, 'CLIENT BETA');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 7, data: { client_id: 6 } });
  });

  it('does not call the API when nothing changed', async () => {
    const user = userEvent.setup();
    renderAt('/bookings/7/edit');

    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(await screen.findByTestId('location')).toHaveTextContent('/bookings/7');
  });

  it('waits for fresh data before showing the form', () => {
    useBooking.mockReturnValue({ data: BOOKING, isLoading: false, isError: false, isFetchedAfterMount: false, refetch });
    renderAt('/bookings/7/edit');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement du booking…');
  });

  it('shows « Booking introuvable » for an unknown booking, and for a malformed id without calling the API', () => {
    useBooking.mockReturnValue({ data: undefined, isError: true, error: Object.assign(new Error('Réservation introuvable.'), { status: 404 }), refetch });
    const { unmount } = renderAt('/bookings/999/edit');
    expect(screen.getByRole('heading', { name: 'Booking introuvable' })).toBeInTheDocument();
    unmount();

    useBooking.mockClear();
    renderAt('/bookings/abc/edit');
    expect(useBooking).toHaveBeenCalledWith(null);
    expect(screen.getByRole('heading', { name: 'Booking introuvable' })).toBeInTheDocument();
  });
});
