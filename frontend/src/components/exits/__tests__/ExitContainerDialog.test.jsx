import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExitContainerDialog from '../ExitContainerDialog';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({
  useExitContainer: vi.fn(),
  useVehicleSearch: vi.fn(),
  useDrivers: vi.fn(),
  useClientSearch: vi.fn(),
  useDestinationSuggestions: vi.fn(),
  mutate: vi.fn(),
  refetch: vi.fn(),
  onSearch: vi.fn(),
}));

vi.mock('../../../hooks/useContainers', () => ({ useExitContainer: h.useExitContainer }));
vi.mock('../../../hooks/useVehicles', () => ({ useVehicleSearch: h.useVehicleSearch }));
vi.mock('../../../hooks/useDrivers', async (importOriginal) => ({ ...(await importOriginal()), useDrivers: h.useDrivers }));
vi.mock('../../../hooks/useClientSearch', () => ({ useClientSearch: h.useClientSearch }));
vi.mock('../../../hooks/useExitDocuments', () => ({ useDestinationSuggestions: h.useDestinationSuggestions }));
// Télécharger / imprimer / partager ont leurs propres tests.
vi.mock('../ExitDocumentActions', () => ({
  default: ({ document, onShare }) => (
    <div>
      <span>actions {document.document_number}</span>
      {onShare && <button onClick={onShare}>stub-partager</button>}
    </div>
  ),
}));
vi.mock('../ShareDialog', () => ({ default: ({ open, document }) => (open ? <div role="dialog" aria-label="stub-share">{document.document_number}</div> : null) }));

const JEAN = { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga' };
const VEHICLES = [
  { id: 4, plate_number: 'TRSRLT0004', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI', status: 'disponible', driver_id: 12, driver: JEAN },
  { id: 5, plate_number: 'CMSRLT0005', trailer_plate_number: null, type: 'PORTEUR', status: 'disponible', driver_id: null, driver: null },
  { id: 6, plate_number: 'SRCE0007', trailer_plate_number: null, type: 'REMORQUE', status: 'disponible', driver_id: null, driver: null },
];
const DRIVERS = [
  { id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122', status: 'actif', permit_category: 'E', vehicle_id: 4, vehicle_plate: 'TRSRLT0004', vehicle_type: 'TRACTEUR_SEMI', vehicle_status: 'disponible' },
  { id: 13, first_name: 'Awa', last_name: 'Ndiaye', phone: null, status: 'actif', permit_category: 'E', vehicle_id: null, vehicle_plate: null },
  { id: 14, first_name: 'Eric', last_name: 'Tchana', phone: null, status: 'inactif', vehicle_id: null, vehicle_plate: null },
  { id: 15, first_name: 'Paul', last_name: 'Ngono', phone: null, status: 'actif', permit_category: 'E', vehicle_id: 9, vehicle_plate: 'LT1234AB', vehicle_type: 'TRACTEUR_SEMI', vehicle_status: 'en_mission' },
  { id: 16, first_name: 'Marie', last_name: 'Eyenga', phone: null, status: 'actif', permit_category: 'E', vehicle_id: 10, vehicle_plate: 'CE5678CD', vehicle_type: 'TRACTEUR_SEMI', vehicle_status: 'disponible' },
];
const CONTAINER_40 = { id: 501, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN', booking: { booking_number: 'BK-2026-001' }, client: { name: 'SOCOPAO' } };
const CONTAINER_20 = { id: 502, container_number: 'MSCU7654321', type: '20FT', state: 'VIDE' };
const RESULT = { container: { id: 501, status: 'en_cours' }, exit_document: { id: 9, document_number: 'BS-2026-000012', processed: false } };

function renderDialog(container = CONTAINER_40, props = {}) {
  const onClose = vi.fn();
  render(<ExitContainerDialog open container={container} bookingId="103" onClose={onClose} {...props} />);
  return { onClose, dialog: screen.getByRole('dialog', { name: `Sortie du conteneur ${container.container_number}` }) };
}

// Options de la liste déroulante ouverte (et non celles des listes natives du formulaire).
const optionTexts = (dialog) => within(within(dialog).getByRole('listbox')).getAllByRole('option').map((option) => option.textContent);
const summaryOf = (dialog) => within(dialog).getByRole('alert', { name: /Corrigez les champs/ });

async function pickVehicle(dialog, plate = /TRSRLT0004/) {
  await userEvent.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
  await userEvent.click(within(dialog).getByRole('option', { name: plate }));
}

async function pickDriver(dialog, name) {
  await userEvent.click(within(dialog).getByRole('combobox', { name: /Chauffeur/ }));
  await userEvent.click(within(dialog).getByRole('option', { name }));
}

/**
 * Remplit le minimum valide : véhicule, destination livrée à un client, motif livraison, plomb (conteneur
 * plein), observations « RAS » et réponse « traité ».
 */
async function fillValid(dialog, { processed = 'Non, en cours', vehicle = true, seal = 'P123456' } = {}) {
  if (vehicle) await pickVehicle(dialog);
  await userEvent.click(within(dialog).getByRole('radio', { name: /Client \/ chargeur/ }));
  await userEvent.click(within(dialog).getByRole('combobox', { name: /Lieu de destination/ }));
  await userEvent.type(within(dialog).getByRole('combobox', { name: /Lieu de destination/ }), 'CAMRAIL Bonabéri');
  await userEvent.click(within(dialog).getByRole('option', { name: /CAMRAIL Bonabéri/ }));
  await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /Motif de la sortie/ }), 'livraison');
  if (seal) await userEvent.type(within(dialog).getByLabelText(/Numéro de plomb/), seal);
  await userEvent.click(within(dialog).getByRole('button', { name: /rien à signaler/i }));
  await userEvent.click(within(dialog).getByRole('radio', { name: new RegExp(processed) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.useExitContainer.mockReturnValue({ mutate: h.mutate, isPending: false });
  h.useVehicleSearch.mockReturnValue({ vehicles: VEHICLES, total: 3, isLoading: false, isError: false, searching: false, onSearch: h.onSearch, refetch: h.refetch });
  h.useDrivers.mockReturnValue({ data: DRIVERS, isLoading: false, isError: false, refetch: vi.fn() });
  h.useClientSearch.mockReturnValue({ options: [{ value: '3', label: 'SOCOPAO', hint: 'CLI-3' }], loading: false, onSearch: vi.fn(), selectedLabel: null });
  h.useDestinationSuggestions.mockReturnValue({ options: [{ value: 'Parc Bonabéri', label: 'Parc Bonabéri' }], loading: false, onSearch: vi.fn() });
});

describe('ExitContainerDialog — contenu', () => {
  it('shows what is already known about the container — type, state, booking, shipper — nothing to retype', () => {
    const { dialog } = renderDialog();
    const known = within(dialog).getByRole('group', { name: 'Conteneur' });
    const valueOf = (term) => within(known).getByText(term).nextElementSibling;

    expect(valueOf('Type')).toHaveTextContent('40HC');
    expect(valueOf('État')).toHaveTextContent('Plein');
    expect(valueOf('Booking')).toHaveTextContent('BK-2026-001');
    expect(valueOf('Expéditeur')).toHaveTextContent('SOCOPAO');
    expect(within(renderDialog(CONTAINER_20).dialog).getByRole('group', { name: 'Conteneur' })).toHaveTextContent('Vide');
  });

  it('numbers its steps', () => {
    const { dialog } = renderDialog();
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      '1Transport',
      '2Destination',
      '3Motif',
      '4Plomb et observations',
      '5Traitement',
    ]);
  });

  it('only looks things up once open (no request before)', () => {
    render(<ExitContainerDialog open={false} container={CONTAINER_40} onClose={() => {}} />);
    expect(h.useVehicleSearch).not.toHaveBeenCalled();
    expect(h.useClientSearch).not.toHaveBeenCalled();
  });

  it('asks the server for available vehicles only', () => {
    renderDialog();
    expect(h.useVehicleSearch).toHaveBeenCalledWith({ filters: { status: 'disponible' } });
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

  it('proposes the driver of the chosen vehicle, and never an inactive driver', async () => {
    const { dialog } = renderDialog();

    await pickVehicle(dialog);

    expect(within(dialog).getByRole('combobox', { name: /Chauffeur/ })).toHaveValue('Jean Mbarga');
    expect(dialog).toHaveTextContent('Chauffeur du véhicule TRSRLT0004, proposé par défaut.');
    expect(dialog).toHaveTextContent('La mission de TRSRLT0004 commence');
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Chauffeur/ }));
    expect(optionTexts(dialog).map((text) => text.split(/Conduit|Sans/)[0])).toEqual(['Jean Mbarga', 'Awa Ndiaye', 'Paul Ngono', 'Marie Eyenga']);
  });

  it('suggests clients for a client destination and past places for the others', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('radio', { name: /Client \/ chargeur/ }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Lieu de destination/ }));
    expect(optionTexts(dialog)).toEqual(['SOCOPAOCLI-3']);

    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(dialog).getByRole('radio', { name: /Terminal portuaire/ }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: /Lieu de destination/ }));
    expect(optionTexts(dialog)).toEqual(['Parc Bonabéri']);
  });

  it('asks for the vessel on an export, and for a precision on « autre »', async () => {
    const { dialog } = renderDialog();
    const reason = within(dialog).getByRole('combobox', { name: /Motif de la sortie/ });

    expect(within(dialog).queryByLabelText(/Navire/)).not.toBeInTheDocument();
    await userEvent.selectOptions(reason, 'export');
    expect(within(dialog).getByLabelText(/Navire/)).toBeRequired();
    expect(within(dialog).getByLabelText(/Numéro de voyage/)).toBeInTheDocument();

    await userEvent.selectOptions(reason, 'autre');
    expect(within(dialog).queryByLabelText(/Navire/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Précisez le motif/)).toBeRequired();
  });
});

describe('ExitContainerDialog — véhicule et chauffeur liés', () => {
  it('proposes the vehicle of the chosen driver when it can leave', async () => {
    const { dialog } = renderDialog();

    await pickDriver(dialog, /Jean Mbarga/);

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('TRSRLT0004');
    expect(dialog).toHaveTextContent('Véhicule de Jean Mbarga, proposé par défaut.');
    expect(dialog).toHaveTextContent('La mission de TRSRLT0004 commence');
  });

  it('proposes the vehicle of a driver even beyond the search results', async () => {
    const { dialog } = renderDialog();

    await pickDriver(dialog, /Marie Eyenga/);

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('CE5678CD');
  });

  it('says why the vehicle of the driver is not proposed (already on a mission)', async () => {
    const { dialog } = renderDialog();

    await pickDriver(dialog, /Paul Ngono/);

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('');
    expect(dialog).toHaveTextContent('Paul Ngono conduit LT1234AB, déjà en mission : choisissez un autre véhicule.');
  });

  it('follows the driver when the vehicle was proposed, never a vehicle chosen by hand', async () => {
    const { dialog } = renderDialog();

    await pickDriver(dialog, /Jean Mbarga/);
    await pickDriver(dialog, /Marie Eyenga/);
    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('CE5678CD');

    await pickVehicle(dialog);
    await pickDriver(dialog, /Awa Ndiaye/);
    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('TRSRLT0004');
  });

  it('tells that a substitute drives for this mission only', async () => {
    const { dialog } = renderDialog();

    await pickVehicle(dialog);
    await pickDriver(dialog, /Awa Ndiaye/);

    expect(dialog).toHaveTextContent('Awa Ndiaye remplace Jean Mbarga pour cette mission ; Jean Mbarga reste le chauffeur attitré de TRSRLT0004.');
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('offers to assign for good a driver without vehicle to a vehicle without driver, to whoever may assign', async () => {
    const { dialog } = renderDialog(CONTAINER_20, { canAssign: true });

    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Awa Ndiaye/);

    const assign = within(dialog).getByRole('checkbox', { name: 'Affecter durablement Awa Ndiaye à CMSRLT0005' });
    expect(assign).toBeChecked();
    expect(dialog).toHaveTextContent('la page Véhicules et la page Chauffeurs l’affichent aussitôt');
  });

  it('does not offer the assignment without the right to assign, and says how it is done', async () => {
    const { dialog } = renderDialog(CONTAINER_20);

    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Awa Ndiaye/);

    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent('CMSRLT0005 n’a pas de chauffeur attitré : Awa Ndiaye le conduit pour cette mission seulement.');
  });

  it('shows the permit category of each driver in the list', async () => {
    h.useDrivers.mockReturnValue({ data: [DRIVERS[0], { ...DRIVERS[1], permit_category: null }], isLoading: false, isError: false, refetch: vi.fn() });
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Chauffeur/ }));

    expect(optionTexts(dialog)).toEqual([
      'Jean MbargaConduit TRSRLT0004 · Permis E · +237 6 99 00 11 22',
      'Awa NdiayeSans véhicule · Catégorie de permis non renseignée',
    ]);
  });

  it('flags a driver whose permit does not allow the chosen vehicle, and sends nothing', async () => {
    h.useDrivers.mockReturnValue({
      data: DRIVERS.map((driver) => (driver.id === 13 ? { ...driver, permit_category: 'C' } : driver)),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { dialog } = renderDialog();
    await fillValid(dialog);

    await pickDriver(dialog, /Awa Ndiaye/);
    const message = 'Permis de catégorie C : Awa Ndiaye ne peut pas conduire TRSRLT0004 (catégorie E exigée).';
    expect(within(dialog).getByText(message, { selector: 'p' })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: /Chauffeur/ })).toBeInvalid();
    // Signalé sous le champ dès le choix ; le récapitulatif n'apparaît qu'à l'envoi.
    expect(within(dialog).queryByRole('alert', { name: /Corrigez les champs/ })).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(h.mutate).not.toHaveBeenCalled();
    expect(summaryOf(dialog)).toHaveTextContent(message);

    await pickDriver(dialog, /Jean Mbarga/);
    expect(within(dialog).queryByText(message, { selector: 'p' })).not.toBeInTheDocument();
  });

  it('flags the regular driver of the vehicle when the permit category is missing', async () => {
    h.useDrivers.mockReturnValue({
      data: DRIVERS.map((driver) => (driver.id === 12 ? { ...driver, permit_category: null } : driver)),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { dialog } = renderDialog();

    await pickVehicle(dialog);

    expect(within(dialog).getByRole('combobox', { name: /Chauffeur/ })).toHaveValue('Jean Mbarga');
    expect(dialog).toHaveTextContent('Jean Mbarga : catégorie du permis non renseignée, impossible de lui confier TRSRLT0004. Complétez sa fiche.');
  });

  it('says why the vehicle of the driver is not proposed (permit)', async () => {
    h.useDrivers.mockReturnValue({
      data: DRIVERS.map((driver) => (driver.id === 16 ? { ...driver, permit_category: 'D' } : driver)),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { dialog } = renderDialog();

    await pickDriver(dialog, /Marie Eyenga/);

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('');
    expect(dialog).toHaveTextContent(
      'Marie Eyenga conduit CE5678CD, mais son permis (catégorie D) ne le permet pas — catégorie E exigée : choisissez un autre véhicule.'
    );
  });

  it('says that the regular driver of the vehicle is out of service, and proposes nobody', async () => {
    h.useDrivers.mockReturnValue({
      data: DRIVERS.map((driver) => (driver.id === 12 ? { ...driver, status: 'inactif', status_reason: 'conge' } : driver)),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { dialog } = renderDialog();

    await pickVehicle(dialog);

    expect(within(dialog).getByRole('combobox', { name: /Chauffeur/ })).toHaveValue('');
    expect(dialog).toHaveTextContent('Jean Mbarga, chauffeur attitré de TRSRLT0004, est hors service (congé) : choisissez le chauffeur de cette mission.');

    await pickDriver(dialog, /Awa Ndiaye/);
    expect(dialog).not.toHaveTextContent('est hors service');
  });

  it('does not offer the assignment to a driver who already has a vehicle', async () => {
    const { dialog } = renderDialog(CONTAINER_20, { canAssign: true });

    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Marie Eyenga/);

    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toHaveValue('CMSRLT0005');
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent('Marie Eyenga conduit habituellement CE5678CD ; cette mission se fait avec CMSRLT0005.');
  });
});

describe('ExitContainerDialog — plomb et observations', () => {
  it('requires the seal of a full container, optional for an empty one, in capitals', async () => {
    const full = renderDialog().dialog;
    expect(within(full).getByLabelText(/Numéro de plomb/)).toBeRequired();
    expect(full).toHaveTextContent('Conteneur plein : il part plombé');

    await userEvent.type(within(full).getByLabelText(/Numéro de plomb/), 'cm 12a');
    expect(within(full).getByLabelText(/Numéro de plomb/)).toHaveValue('CM 12A');

    const empty = renderDialog(CONTAINER_20).dialog;
    expect(within(empty).getByLabelText(/Numéro de plomb/)).not.toBeRequired();
    expect(within(empty).getByText('(facultatif)', { selector: 'label[for$="-seal"] span' })).toBeInTheDocument();
  });

  it('requires the observations, fills « RAS » in one click and counts the characters', async () => {
    const { dialog } = renderDialog();
    const notes = within(dialog).getByLabelText(/Observations/);

    expect(notes).toBeRequired();
    expect(dialog).toHaveTextContent('0 / 500');
    await userEvent.click(within(dialog).getByRole('button', { name: /rien à signaler/i }));
    expect(notes).toHaveValue('RAS');
    expect(dialog).toHaveTextContent('3 / 500');
  });
});

describe('ExitContainerDialog — validation', () => {
  it('sends nothing and lists what is missing, with a focused summary and errors under the fields', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(h.mutate).not.toHaveBeenCalled();
    const summary = summaryOf(dialog);
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('Corrigez les champs signalés');
    [
      'Choisissez le véhicule qui emporte le conteneur.',
      'Choisissez le chauffeur qui conduit.',
      'Indiquez où va le conteneur.',
      'Indiquez le lieu de destination.',
      'Choisissez le motif de la sortie.',
      'Indiquez le numéro de plomb : un conteneur plein part plombé.',
      'Saisissez les observations (« RAS » s’il n’y a rien à signaler).',
      'Indiquez si le conteneur est traité.',
    ].forEach((message) => expect(within(summary).getByText(message)).toBeInTheDocument());
    expect(within(dialog).getByRole('combobox', { name: /Véhicule/ })).toBeInvalid();
    expect(within(dialog).getByLabelText(/Numéro de plomb/)).toBeInvalid();
    expect(within(dialog).getByLabelText(/Observations/)).toBeInvalid();
  });

  it('asks for observations of three characters at least', async () => {
    const { dialog } = renderDialog();
    await userEvent.type(within(dialog).getByLabelText(/Observations/), 'ok');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(summaryOf(dialog)).toHaveTextContent('Les observations doivent contenir au moins 3 caractères.');
  });

  it('forces an explicit answer to « traité » (no default)', async () => {
    const { dialog } = renderDialog();

    expect(within(dialog).getByRole('radio', { name: /Oui, traité/ })).not.toBeChecked();
    expect(within(dialog).getByRole('radio', { name: /Non, en cours/ })).not.toBeChecked();
  });

  it('requires the vessel of an export and the precision of an « autre »', async () => {
    const { dialog } = renderDialog();
    await fillValid(dialog);
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /Motif de la sortie/ }), 'export');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(summaryOf(dialog)).toHaveTextContent('Le navire est requis pour un export.');
    expect(h.mutate).not.toHaveBeenCalled();

    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /Motif de la sortie/ }), 'autre');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(summaryOf(dialog)).toHaveTextContent('Précisez le motif de la sortie.');
  });

  it('corrects an error as soon as the field is fixed', async () => {
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(summaryOf(dialog)).toHaveTextContent('Choisissez le véhicule');

    await pickVehicle(dialog);

    expect(summaryOf(dialog)).not.toHaveTextContent('Choisissez le véhicule');
  });
});

describe('ExitContainerDialog — envoi', () => {
  it('sends the typed exit with what the stats need, driver of the vehicle by default', async () => {
    const { dialog } = renderDialog();

    await fillValid(dialog);
    await userEvent.clear(within(dialog).getByLabelText(/Observations/));
    await userEvent.type(within(dialog).getByLabelText(/Observations/), 'Fragile');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(h.mutate).toHaveBeenCalledWith(
      {
        id: 501,
        bookingId: '103',
        type: '40HC',
        inlineError: true,
        data: {
          vehicle_id: 4,
          driver_id: 12,
          destination_type: 'client',
          destination_name: 'CAMRAIL Bonabéri',
          reason: 'livraison',
          seal_number: 'P123456',
          notes: 'Fragile',
          processed: false,
        },
      },
      expect.any(Object)
    );
  });

  it('sends the vessel and voyage of an export, and drops them when the reason changes', async () => {
    const { dialog } = renderDialog();
    await fillValid(dialog, { processed: 'Oui, traité' });
    const reason = within(dialog).getByRole('combobox', { name: /Motif de la sortie/ });

    await userEvent.selectOptions(reason, 'export');
    await userEvent.type(within(dialog).getByLabelText(/Navire/), 'MSC Anna');
    await userEvent.type(within(dialog).getByLabelText(/Numéro de voyage/), '045E');
    await userEvent.selectOptions(reason, 'transfert');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    const { data } = h.mutate.mock.calls[0][0];
    expect(data).toMatchObject({ reason: 'transfert', processed: true });
    expect(data).not.toHaveProperty('vessel_name');
    expect(data).not.toHaveProperty('voyage_number');
  });

  it('sends an empty container without seal', async () => {
    const { dialog } = renderDialog(CONTAINER_20);
    await fillValid(dialog, { seal: null });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(h.mutate.mock.calls[0][0].data).not.toHaveProperty('seal_number');
    expect(h.mutate.mock.calls[0][0].data.notes).toBe('RAS');
  });

  it('asks for the lasting assignment when it is kept checked, not when it is unchecked', async () => {
    const { dialog } = renderDialog(CONTAINER_20, { canAssign: true });
    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Awa Ndiaye/);
    await fillValid(dialog, { vehicle: false, seal: null });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(h.mutate.mock.calls[0][0].data).toMatchObject({ vehicle_id: 5, driver_id: 13, assign_driver: true });

    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Affecter durablement/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(h.mutate.mock.calls[1][0].data).not.toHaveProperty('assign_driver');
  });

  it('never asks for an assignment the dialog no longer offers (pairing changed)', async () => {
    const { dialog } = renderDialog(CONTAINER_20, { canAssign: true });
    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Awa Ndiaye/);
    await pickVehicle(dialog, /TRSRLT0004/);
    await fillValid(dialog, { vehicle: false, seal: null });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));
    expect(h.mutate.mock.calls[0][0].data).not.toHaveProperty('assign_driver');
    // Quatre listes déroulantes manipulées : plus de 5 s quand toutes les suites tournent ensemble.
  }, 30_000);

  it('confirms the assignment on the success screen', async () => {
    h.mutate.mockImplementation((_variables, { onSuccess }) =>
      onSuccess({ ...RESULT, driver_assignment: { vehicle_id: 5, plate_number: 'CMSRLT0005', driver_id: 13, driver_name: 'Awa Ndiaye' } })
    );
    const { dialog } = renderDialog(CONTAINER_20, { canAssign: true });
    await pickVehicle(dialog, /CMSRLT0005/);
    await pickDriver(dialog, /Awa Ndiaye/);
    await fillValid(dialog, { vehicle: false, seal: null });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(screen.getByRole('dialog', { name: 'Sortie enregistrée' })).toHaveTextContent('Awa Ndiaye est désormais le chauffeur attitré de CMSRLT0005.');
  });

  it('keeps a driver chosen by hand when another vehicle is picked', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Chauffeur/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /Awa Ndiaye/ }));
    await fillValid(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(h.mutate.mock.calls[0][0].data.driver_id).toBe(13);
  });

  it('shows the success screen with the document number, and offers to share it', async () => {
    h.mutate.mockImplementation((_variables, { onSuccess }) => onSuccess(RESULT));
    const { dialog } = renderDialog();

    await fillValid(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    const done = screen.getByRole('dialog', { name: 'Sortie enregistrée' });
    expect(done).toHaveTextContent('BS-2026-000012');
    expect(done).toHaveTextContent('Conteneur en cours (sorti, non traité)');
    expect(within(done).getByRole('status')).toHaveFocus();
    expect(within(done).getByText('actions BS-2026-000012')).toBeInTheDocument();

    await userEvent.click(within(done).getByRole('button', { name: 'stub-partager' }));
    expect(screen.getByRole('dialog', { name: 'stub-share' })).toHaveTextContent('BS-2026-000012');
  });

  it('hides sharing from someone who cannot process containers', async () => {
    h.mutate.mockImplementation((_variables, { onSuccess }) => onSuccess(RESULT));
    const { dialog } = renderDialog(CONTAINER_40, { canShare: false });

    await fillValid(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(screen.queryByRole('button', { name: 'stub-partager' })).not.toBeInTheDocument();
  });

  it('says the container is processed when the exit completes it', async () => {
    h.mutate.mockImplementation((_variables, { onSuccess }) =>
      onSuccess({ ...RESULT, exit_document: { ...RESULT.exit_document, processed: true }, container: { id: 501, status: 'traite' } })
    );
    const { dialog } = renderDialog();

    await fillValid(dialog, { processed: 'Oui, traité' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(screen.getByRole('dialog', { name: 'Sortie enregistrée, conteneur traité' })).toHaveTextContent('Conteneur traité');
  });

  it('shows the refusal of the server in the dialog and reloads the vehicles', async () => {
    h.mutate.mockImplementation((_variables, { onError }) =>
      onError(Object.assign(new Error('Le véhicule TRSRLT0004 vient de partir en mission : actualisez la page.'), { status: 409 }))
    );
    const { dialog } = renderDialog();

    await fillValid(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Valider la sortie' }));

    expect(within(dialog).getByText('Le véhicule TRSRLT0004 vient de partir en mission : actualisez la page.')).toBeInTheDocument();
    expect(h.refetch).toHaveBeenCalled();
  });

  it('cannot be closed while sending', async () => {
    h.useExitContainer.mockReturnValue({ mutate: h.mutate, isPending: true });
    const { dialog, onClose } = renderDialog();

    await userEvent.keyboard('{Escape}');

    expect(onClose).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: 'Validation…' })).toBeDisabled();
  });

  it('disables the exit when the vehicles cannot be loaded', () => {
    h.useVehicleSearch.mockReturnValue({ vehicles: [], total: 0, isLoading: false, isError: true, searching: false, onSearch: h.onSearch, refetch: h.refetch });
    const { dialog } = renderDialog();

    expect(within(dialog).getByRole('button', { name: 'Valider la sortie' })).toBeDisabled();
    expect(dialog).toHaveTextContent('la sortie exige un véhicule');
  });
});

describe('ExitContainerDialog — anglais', () => {
  it('is translated: title, fields, choices and errors', async () => {
    await i18n.changeLanguage('en');
    render(<ExitContainerDialog open container={CONTAINER_40} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Exit of container MSCU1234567' });

    expect(within(dialog).getByRole('radio', { name: /Port terminal/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /Yes, processed/ })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm the exit' }));
    expect(within(dialog).getByRole('alert', { name: /Fix the fields/ })).toHaveTextContent('Choose the vehicle that takes the container.');
    expect(within(dialog).getByRole('group', { name: 'Container' })).toHaveTextContent('Full');
    await userEvent.click(within(dialog).getByRole('button', { name: /Nothing to report/ }));
    expect(within(dialog).getByLabelText(/Remarks/)).toHaveValue('Nothing to report');
    await i18n.changeLanguage('fr');
  });

  it('explains a permit refusal in English', async () => {
    h.useDrivers.mockReturnValue({
      data: DRIVERS.map((driver) => (driver.id === 12 ? { ...driver, permit_category: 'C' } : driver)),
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    await i18n.changeLanguage('en');
    render(<ExitContainerDialog open container={CONTAINER_40} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Exit of container MSCU1234567' });

    await userEvent.click(within(dialog).getByRole('combobox', { name: /Vehicle/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /TRSRLT0004/ }));

    expect(dialog).toHaveTextContent('Category C licence: Jean Mbarga cannot drive TRSRLT0004 (category E required).');
    await i18n.changeLanguage('fr');
  });
});
