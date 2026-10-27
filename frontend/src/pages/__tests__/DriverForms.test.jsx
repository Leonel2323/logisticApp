import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DriverNew from '../DriverNew';
import DriverEdit from '../DriverEdit';
import { todayInDouala } from '../../utils/date';

const h = vi.hoisted(() => ({
  useDriver: vi.fn(),
  useCreateDriver: vi.fn(),
  useUpdateDriver: vi.fn(),
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  refetch: vi.fn(),
  useAuth: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../hooks/useDrafts', () => import('../../test/draftsMock'));
vi.mock('../../hooks/useDrivers', () => ({ useDriver: h.useDriver, useCreateDriver: h.useCreateDriver, useUpdateDriver: h.useUpdateDriver }));
vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));

const MANAGER = ['drivers:read', 'drivers:create', 'drivers:update'];
const asUser = (permissions = MANAGER) => h.useAuth.mockReturnValue({ user: { id: 1 }, can: (p) => permissions.includes(p) });

const addDays = (days) => new Date(Date.parse(`${todayInDouala()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const FUTURE = addDays(400);

const DRIVER = {
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  full_name: 'Jean Mbarga',
  phone: '+237699001122',
  email: 'jean@sobro.cm',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: FUTURE,
  status: 'actif',
};

function mockDriver(driver = DRIVER, state = {}) {
  h.useDriver.mockReturnValue({ data: driver, isLoading: false, isError: false, error: null, isFetchedAfterMount: true, refetch: h.refetch, ...state });
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <>
      <p data-testid="location">{location.pathname + location.search}</p>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
    </>
  );
}

function renderAt(path, state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/drivers/new" element={<DriverNew />} />
        <Route path="/drivers/:id/edit" element={<DriverEdit />} />
        <Route path="/drivers/:id" element={<LocationDisplay />} />
        <Route path="/drivers" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;
// Le champ de formulaire portant ce libellé (sans l'étoile des champs requis) : « Nom » ne doit pas
// retrouver « Prénom », ni « Statut » la section du même nom.
const field = (name) => {
  const label = new RegExp(String.raw`^${name}\s*\*?$`);
  const control = screen.queryAllByLabelText(label).find((element) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName));
  if (!control) throw new Error(`Champ introuvable : ${name}`);
  return control;
};

async function fillValidDriver() {
  await userEvent.type(field('Prénom'), 'Awa');
  await userEvent.type(field('Nom'), 'Ndiaye');
  await userEvent.type(field('Numéro de permis'), 'cm-pl 000010');
  await userEvent.selectOptions(field('Catégorie'), 'D');
  await userEvent.type(field("Date d'expiration"), FUTURE);
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockDriver();
  h.useCreateDriver.mockReturnValue({ mutateAsync: h.createMutateAsync, isPending: false });
  h.useUpdateDriver.mockReturnValue({ mutateAsync: h.updateMutateAsync, isPending: false });
  h.createMutateAsync.mockResolvedValue({ id: 40, first_name: 'Awa', last_name: 'Ndiaye', full_name: 'Awa Ndiaye', permit_status: 'valid', permit_days_left: 400 });
  h.updateMutateAsync.mockResolvedValue({ id: 4, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga' });
});

describe('DriverNew', () => {
  it('starts on the first name, never asks for a status, and shows the breadcrumb', () => {
    renderAt('/drivers/new');

    expect(screen.getByRole('heading', { level: 1, name: 'Nouveau chauffeur' })).toBeInTheDocument();
    expect(field('Prénom')).toHaveFocus();
    // Un chauffeur est créé en service ; la mise hors service se fait depuis sa fiche, avec un motif.
    expect(screen.queryByLabelText(/^Statut/)).not.toBeInTheDocument();
    expect(screen.getByText('Camion porteur : catégorie C, D ou E · Tracteur + semi-remorque : catégorie E.')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: "Fil d'Ariane" })).getByRole('link', { name: 'Chauffeurs' })).toHaveAttribute('href', '/drivers');
  });

  it('refuses to send an empty form, focusing the error summary with every missing field', async () => {
    renderAt('/drivers/new');

    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    expect(h.createMutateAsync).not.toHaveBeenCalled();
    const summary = await screen.findByRole('alert', { name: '5 champs sont à corriger' });
    await waitFor(() => expect(summary).toHaveFocus());
    expect(within(summary).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Prénom',
      'Nom',
      'Numéro de permis',
      'Catégorie',
      "Date d'expiration",
    ]);
    expect(screen.getByText('Le prénom est requis.', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('La catégorie du permis est requise.', { selector: 'p' })).toBeInTheDocument();
  });

  it('shows the permit number as it will be stored', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field('Numéro de permis'), 'cm-pl 000010');

    expect(screen.getByText('CM-PL000010')).toBeInTheDocument();
  });

  it('previews the international phone number', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field('Téléphone'), '699 00 11 22');

    expect(screen.getByText('+237 6 99 00 11 22')).toBeInTheDocument();
  });

  it('refuses an expired permit date with an explicit message', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field("Date d'expiration"), addDays(-3));
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    expect(await screen.findAllByText(/Ce permis est déjà expiré/)).not.toHaveLength(0);
    expect(h.createMutateAsync).not.toHaveBeenCalled();
  });

  it('refuses a date more than 20 years away (typo guard)', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field("Date d'expiration"), addDays(365 * 25));
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    expect((await screen.findAllByText(/trop lointaine/)).length).toBeGreaterThan(0);
  });

  it('warns before sending when the permit expires within 30 days', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field("Date d'expiration"), addDays(10));

    expect(screen.getByText(/pensez à faire renouveler ce permis/)).toBeInTheDocument();
  });

  it('refuses a malformed permit number, e-mail and phone', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field('Numéro de permis'), 'AB');
    await userEvent.type(field('E-mail'), 'pas-un-email');
    await userEvent.type(field('Téléphone'), '12');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    const text = document.body.textContent;
    expect(text).toContain('Le numéro de permis doit contenir 3 à 50 caractères');
    expect(text).toContain("L'adresse e-mail n'est pas valide");
    expect(text).toContain('Numéro invalide : 8 à 15 chiffres');
    expect(h.createMutateAsync).not.toHaveBeenCalled();
  });

  it('creates the driver with a normalized payload, then opens his detail', async () => {
    renderAt('/drivers/new', { returnTo: { to: '/drivers?status=actif', state: null } });

    await fillValidDriver();
    await userEvent.type(field('Téléphone'), '699 00 11 22');
    await userEvent.type(field('E-mail'), '  Awa@SOBRO.cm ');
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    await waitFor(() => expect(location()).toBe('/drivers/40'));
    expect(h.createMutateAsync).toHaveBeenCalledWith({
      first_name: 'Awa',
      last_name: 'Ndiaye',
      phone: '699 00 11 22',
      email: 'awa@sobro.cm',
      permit_number: 'CM-PL000010',
      permit_category: 'D',
      permit_expiry: FUTURE,
    });
    expect(h.showToast).toHaveBeenCalledWith('Chauffeur « Awa Ndiaye » créé.');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toEqual({ from: '/drivers?status=actif' });
  });

  it('leaves out an empty phone and e-mail', async () => {
    renderAt('/drivers/new');

    await fillValidDriver();
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    await waitFor(() => expect(h.createMutateAsync).toHaveBeenCalled());
    const payload = h.createMutateAsync.mock.calls[0][0];
    expect(payload).not.toHaveProperty('phone');
    expect(payload).not.toHaveProperty('email');
  });

  it('warns in the confirmation when the new permit expires soon', async () => {
    h.createMutateAsync.mockResolvedValue({ id: 41, full_name: 'Awa Ndiaye', permit_status: 'expiring', permit_days_left: 10 });
    renderAt('/drivers/new');

    await fillValidDriver();
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    await waitFor(() => expect(h.showToast).toHaveBeenCalledWith('Chauffeur « Awa Ndiaye » créé. Attention : son permis expire dans 10 jours.'));
  });

  it('places a duplicate permit refusal under the permit field', async () => {
    h.createMutateAsync.mockRejectedValue(new Error('Le numéro de permis « CM-PL000010 » est déjà attribué à Paul Essomba.'));
    renderAt('/drivers/new');

    await fillValidDriver();
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    const error = await screen.findByText('Le numéro de permis « CM-PL000010 » est déjà attribué à Paul Essomba.', { selector: 'p' });
    expect(field('Numéro de permis')).toHaveAttribute('aria-describedby', error.id);
  });

  it('shows a general refusal at the top of the form', async () => {
    h.createMutateAsync.mockRejectedValue(new Error('Impossible de joindre le serveur. Vérifiez votre connexion, puis réessayez.'));
    renderAt('/drivers/new');

    await fillValidDriver();
    await userEvent.click(screen.getByRole('button', { name: 'Créer le chauffeur' }));

    expect(await screen.findByText(/Impossible de joindre le serveur/)).toBeInTheDocument();
  });

  it('goes back to the page it came from on cancel', async () => {
    renderAt('/drivers/new', { returnTo: { to: '/drivers?permit_category=C', state: null } });

    await userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    expect(location()).toBe('/drivers?permit_category=C');
  });

  it('asks before abandoning a typed form', async () => {
    renderAt('/drivers/new');

    await userEvent.type(field('Prénom'), 'Awa');
    await userEvent.click(screen.getAllByRole('button', { name: 'Annuler' })[0]);

    // Trois choix : abandonner, continuer la saisie, continuer plus tard (brouillon).
    const dialog = screen.getByRole('dialog', { name: 'Quitter la saisie ?' });
    expect(dialog).toHaveTextContent('les informations saisies pour ce chauffeur sont définitivement perdues.');
    expect(within(dialog).getByRole('button', { name: 'Continuer plus tard' })).toBeInTheDocument();
  });
});

describe('DriverEdit', () => {
  it('fills the form with the driver', () => {
    renderAt('/drivers/4/edit');

    expect(screen.getByRole('heading', { level: 1, name: 'Modifier Jean Mbarga' })).toBeInTheDocument();
    expect(field('Prénom')).toHaveValue('Jean');
    expect(field('Téléphone')).toHaveValue('+237699001122');
    expect(field('Numéro de permis')).toHaveValue('CM-PL-000001');
    expect(field('Catégorie')).toHaveValue('C');
    expect(field("Date d'expiration")).toHaveValue(FUTURE);
    expect(screen.queryByLabelText(/^Statut/)).not.toBeInTheDocument();
  });

  it('sends only the changed fields, an emptied phone as null', async () => {
    renderAt('/drivers/4/edit', { from: '/drivers?status=actif' });

    await userEvent.clear(field('Téléphone'));
    await userEvent.clear(field('Nom'));
    await userEvent.type(field('Nom'), 'Mbarga Ndzana');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(location()).toBe('/drivers/4'));
    expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 4, data: { phone: null, last_name: 'Mbarga Ndzana' } });
    expect(h.showToast).toHaveBeenCalledWith('Chauffeur « Jean Mbarga » modifié.');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({ from: '/drivers?status=actif' });
  });

  it('sends nothing when the input comes back to the saved values', async () => {
    renderAt('/drivers/4/edit');

    await userEvent.clear(field('Téléphone'));
    await userEvent.type(field('Téléphone'), '699 00 11 22');
    await userEvent.clear(field('Numéro de permis'));
    await userEvent.type(field('Numéro de permis'), 'cm-pl-000001');
    await userEvent.clear(field('E-mail'));
    await userEvent.type(field('E-mail'), 'JEAN@sobro.cm');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(location()).toBe('/drivers/4'));
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it('renews the permit with a new future date', async () => {
    renderAt('/drivers/4/edit');

    const renewed = addDays(900);
    await userEvent.clear(field("Date d'expiration"));
    await userEvent.type(field("Date d'expiration"), renewed);
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 4, data: { permit_expiry: renewed } }));
  });

  it('does not block a name correction on a driver whose permit already expired', async () => {
    const expired = addDays(-20);
    mockDriver({ ...DRIVER, permit_expiry: expired });
    renderAt('/drivers/4/edit');

    expect(screen.getByText(/Expiré depuis le/)).toBeInTheDocument();
    await userEvent.clear(field('Nom'));
    await userEvent.type(field('Nom'), 'Ndzana');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 4, data: { last_name: 'Ndzana' } }));
  });

  it('refuses to move the expiry to a past date', async () => {
    renderAt('/drivers/4/edit');

    await userEvent.clear(field("Date d'expiration"));
    await userEvent.type(field("Date d'expiration"), addDays(-1));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect((await screen.findAllByText(/Ce permis est déjà expiré/)).length).toBeGreaterThan(0);
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
  });

  it('does not let an existing permit number be erased', async () => {
    renderAt('/drivers/4/edit');

    await userEvent.clear(field('Numéro de permis'));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect((await screen.findAllByText('Le numéro de permis est requis.')).length).toBeGreaterThan(0);
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
  });

  it('lets a legacy driver without permit stay without one while his name changes', async () => {
    mockDriver({ ...DRIVER, permit_number: null, permit_category: null, permit_expiry: null });
    renderAt('/drivers/4/edit');

    await userEvent.clear(field('Prénom'));
    await userEvent.type(field('Prénom'), 'Jeannot');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 4, data: { first_name: 'Jeannot' } }));
  });

  it('refuses a category that no longer allows the vehicle the driver drives', async () => {
    mockDriver({ ...DRIVER, permit_category: 'E', vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } });
    renderAt('/drivers/4/edit');

    expect(screen.getByText(/Conduit TRSRLT0018 \(tracteur \+ semi-remorque\) : catégorie E exigée\./)).toBeInTheDocument();
    await userEvent.selectOptions(field('Catégorie'), 'D');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    const error = await screen.findByText(
      'Avec la catégorie D, Jean Mbarga ne pourrait plus conduire TRSRLT0018 (catégorie E exigée) : retirez-le d’abord de ce véhicule.',
      { selector: 'p' }
    );
    expect(field('Catégorie')).toHaveAttribute('aria-describedby', expect.stringContaining(error.id));
    expect(h.updateMutateAsync).not.toHaveBeenCalled();
  });

  it('lets a non-compliant saved category be fixed, or the rest of the record be edited', async () => {
    mockDriver({ ...DRIVER, permit_category: 'C', vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' } });
    renderAt('/drivers/4/edit');

    await userEvent.clear(field('Prénom'));
    await userEvent.type(field('Prénom'), 'Jeannot');
    await userEvent.selectOptions(field('Catégorie'), 'E');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    await waitFor(() => expect(h.updateMutateAsync).toHaveBeenCalledWith({ id: 4, data: { first_name: 'Jeannot', permit_category: 'E' } }));
  });

  it('places a server refusal about the category under the category field', async () => {
    h.updateMutateAsync.mockRejectedValue(
      new Error('Le permis de Jean Mbarga (catégorie D) ne permet pas de conduire un tracteur + semi-remorque : catégorie E exigée.')
    );
    renderAt('/drivers/4/edit');

    await userEvent.selectOptions(field('Catégorie'), 'D');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    const error = await screen.findByText(/ne permet pas de conduire un tracteur/, { selector: 'p' });
    expect(field('Catégorie')).toHaveAttribute('aria-describedby', expect.stringContaining(error.id));
  });

  it('waits for fresh data before filling the form', () => {
    mockDriver(DRIVER, { isFetchedAfterMount: false });
    renderAt('/drivers/4/edit');

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText('Chargement du chauffeur…')).toBeInTheDocument();
  });

  it('shows « not found » for a 404 and for an invalid id', () => {
    mockDriver(null, { isError: true, error: Object.assign(new Error('Chauffeur introuvable.'), { status: 404 }) });
    const { unmount } = renderAt('/drivers/99/edit');
    expect(screen.getByRole('heading', { name: 'Chauffeur introuvable' })).toBeInTheDocument();
    unmount();

    renderAt('/drivers/abc/edit');
    expect(screen.getByRole('heading', { name: 'Chauffeur introuvable' })).toBeInTheDocument();
  });

  it('offers to retry on a server error', async () => {
    mockDriver(null, { isError: true, error: new Error('Impossible de joindre le serveur.') });
    renderAt('/drivers/4/edit');

    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(h.refetch).toHaveBeenCalled();
  });

  it('explains instead of failing when the profile cannot edit', () => {
    asUser(['drivers:read']);
    renderAt('/drivers/4/edit');

    expect(screen.getByRole('heading', { name: 'Modification impossible' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la fiche' })).toHaveAttribute('href', '/drivers/4');
  });
});
