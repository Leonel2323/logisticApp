import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import ThirdParties from '../ThirdParties';
import LocationProbe from '../../test/LocationProbe';

const { useAuth, showToast, useThirdParties, createMutateAsync, updateMutateAsync, deleteMutate, refetch } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  useThirdParties: vi.fn(),
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useThirdParties,
  useCreateThirdParty: () => ({ mutateAsync: createMutateAsync }),
  useUpdateThirdParty: () => ({ mutateAsync: updateMutateAsync }),
  useDeleteThirdParty: () => ({ mutate: deleteMutate, isPending: false }),
}));

const MANAGER = ['third_parties:read', 'third_parties:create', 'third_parties:update'];
const ADMIN = [...MANAGER, 'third_parties:delete'];
const OPERATOR = ['third_parties:read'];
const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });

const ROWS = [
  { id: 1, code: 'PAD', name: 'Port Autonome de Douala', kind: 'port', niu: null, active: true },
  { id: 2, code: 'MAERSK', name: 'Maersk Cameroun', kind: 'armateur', niu: 'M012345678901A', active: false },
];

function mockList({ rows = ROWS, total = rows.length, ...state } = {}) {
  useThirdParties.mockReturnValue({
    data: { third_parties: rows, pagination: { page: 1, limit: 10, total, totalPages: Math.ceil(total / 10) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function renderPage(entry = '/facturation/tiers') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/facturation/tiers"
          element={
            <>
              <ThirdParties />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  asUser(ADMIN);
  mockList();
  createMutateAsync.mockImplementation(async (data) => ({ id: 9, code: 'TIE0001', ...data }));
  updateMutateAsync.mockImplementation(async ({ id, data }) => ({ ...ROWS.find((r) => r.id === id), ...data }));
});

describe('ThirdParties — liste', () => {
  it('shows the title, the count and every third party with its kind, NIU and status', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Tiers payés' })).toBeInTheDocument();
    expect(screen.getByText('2 tiers')).toBeInTheDocument();
    const list = screen.getByTestId('third-parties-results');
    expect(within(list).getAllByText('Port Autonome de Douala').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Armateur').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('M012345678901A').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Inactif').length).toBeGreaterThan(0);
  });

  it('reads clean filters from the URL (an unknown kind is ignored, never sent)', () => {
    renderPage('/facturation/tiers?kind=fournisseur&search=kribi&active=true&page=2');

    expect(useThirdParties).toHaveBeenCalledWith({ search: 'kribi', active: 'true', page: 2, limit: 10 });
  });

  it('filters by kind through the URL', async () => {
    renderPage();

    await userEvent.selectOptions(screen.getByLabelText('Catégorie'), 'douane');

    expect(screen.getByTestId('location')).toHaveTextContent('kind=douane');
  });

  it('shows a skeleton while loading and an error with a retry', async () => {
    mockList({ isLoading: true, data: undefined });
    const { unmount } = renderPage();
    expect(screen.getByRole('status', { name: 'Chargement des tiers' })).toBeInTheDocument();
    unmount();

    mockList({ isError: true, error: new Error('Serveur indisponible.'), data: undefined });
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur indisponible.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('offers to create the first third party when the list is empty', () => {
    mockList({ rows: [] });
    renderPage();

    expect(screen.getByText('Aucun tiers trouvé')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer un tiers' })).toBeInTheDocument();
  });
});

describe('ThirdParties — droits', () => {
  it('lets an operator read only: no create, edit or delete action', () => {
    asUser(OPERATOR);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau tiers' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Modifier / })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /^Supprimer / })).toHaveLength(0);
  });

  it('lets a supervisor create and edit but not delete', () => {
    asUser(MANAGER);
    renderPage();

    expect(screen.getByRole('button', { name: 'Nouveau tiers' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Modifier Port Autonome de Douala' }).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole('button', { name: /^Supprimer / })).toHaveLength(0);
  });
});

describe('ThirdParties — création et modification', () => {
  it('creates a third party with a normalised NIU and confirms with its code', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau tiers' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau tiers' });
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), '  Transports Ndong ');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Catégorie/), 'transporteur');
    await userEvent.type(within(dialog).getByLabelText('NIU'), 'p987 6543 2109 8z');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(createMutateAsync).toHaveBeenCalledWith({ name: 'Transports Ndong', kind: 'transporteur', niu: 'P987654321098Z' });
    expect(showToast).toHaveBeenCalledWith('Tiers « Transports Ndong » créé (TIE0001).');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('checks the fields before sending: name, kind and NIU format', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau tiers' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau tiers' });
    await userEvent.type(within(dialog).getByLabelText('NIU'), 'M01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('Le nom doit contenir 2 à 150 caractères.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choisissez une catégorie.')).toBeInTheDocument();
    expect(within(dialog).getByText('Le NIU doit contenir 14 caractères (lettres et chiffres).')).toBeInTheDocument();
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('shows a duplicate refused by the server under the name, and keeps the dialog open', async () => {
    createMutateAsync.mockRejectedValue(Object.assign(new Error('Le tiers « Trésor public » existe déjà.'), { status: 409 }));
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Nouveau tiers' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau tiers' });
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), 'TRESOR PUBLIC');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Catégorie/), 'tresor');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('Le tiers « Trésor public » existe déjà.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('sends only the changed fields when editing, including deactivation', async () => {
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Modifier Port Autonome de Douala' })[0]);
    const dialog = screen.getByRole('dialog', { name: 'Modifier le tiers' });
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveValue('Port Autonome de Douala');
    await userEvent.click(within(dialog).getByLabelText('Tiers actif (proposé à la saisie)'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 1, data: { active: false } });
    expect(showToast).toHaveBeenCalledWith('Tiers « Port Autonome de Douala » modifié.');
  });
});

describe('ThirdParties — suppression', () => {
  it('asks for confirmation, focus on Cancel, then deletes and confirms', async () => {
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Supprimer Maersk Cameroun' })[0]);
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce tiers ?' });
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(2, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Tiers « Maersk Cameroun » supprimé.');
  });

  it('keeps the dialog open with the server refusal when the third party is used', async () => {
    deleteMutate.mockImplementation((id, { onError }) =>
      onError(new Error('Opération impossible : une donnée liée est introuvable ou encore utilisée.'))
    );
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Supprimer Maersk Cameroun' })[0]);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Supprimer ce tiers ?' })).getByRole('button', { name: 'Supprimer' }));

    expect(await screen.findByText('Opération impossible : une donnée liée est introuvable ou encore utilisée.')).toBeInTheDocument();
  });
});

describe('ThirdParties — anglais', () => {
  it('shows its own texts in English', async () => {
    await i18n.changeLanguage('en');
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Paid third parties' })).toBeInTheDocument();
    expect(screen.getByText('2 third parties')).toBeInTheDocument();
    expect(screen.getAllByText('Shipping line').length).toBeGreaterThan(0);
    // Composants partagés aussi : pagination et filtres suivent la langue.
    expect(screen.getByLabelText('Rows per page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });
});

describe('ThirdParties — qualité de la saisie', () => {
  async function openCreate() {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau tiers' }));
    return screen.getByRole('dialog', { name: 'Nouveau tiers' });
  }

  it('checks a field as soon as it is left, before any submit', async () => {
    const dialog = await openCreate();

    await userEvent.type(within(dialog).getByLabelText('NIU'), 'M01');
    await userEvent.tab();

    expect(await within(dialog).findByText('Le NIU doit contenir 14 caractères (lettres et chiffres).')).toBeInTheDocument();
  });

  it('lists several errors in a focused summary whose items lead to their field', async () => {
    const dialog = await openCreate();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    const summary = await within(dialog).findByRole('alert', { name: '2 champs à corriger' });
    await waitFor(() => expect(summary).toHaveFocus());
    await userEvent.click(within(summary).getByRole('button', { name: /^Catégorie/ }));
    expect(within(dialog).getByLabelText(/^Catégorie/)).toHaveFocus();
  });

  it('asks before throwing away what was typed, and keeps it when the user goes on', async () => {
    const dialog = await openCreate();
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), 'Transports Ndong');

    await userEvent.keyboard('{Escape}');

    const keep = within(dialog).getByRole('button', { name: 'Continuer la saisie' });
    expect(keep).toHaveFocus();
    expect(within(dialog).getByText('Abandonner la saisie ?')).toBeInTheDocument();
    await userEvent.click(keep);
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveValue('Transports Ndong');
  });

  it('closes after confirming the abandon, without saving anything', async () => {
    const dialog = await openCreate();
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), 'Transports Ndong');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createMutateAsync).not.toHaveBeenCalled();
  });

  it('closes at once when nothing was typed', async () => {
    await openCreate();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('ThirdParties — champ obligatoire quitté sans saisie', () => {
  it('does not flag an empty required field when it is only left, only at submit', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau tiers' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau tiers' });

    await userEvent.click(within(dialog).getByLabelText(/^Nom/));
    await userEvent.tab();

    expect(within(dialog).queryByText('Le nom doit contenir 2 à 150 caractères.')).not.toBeInTheDocument();
  });
});
