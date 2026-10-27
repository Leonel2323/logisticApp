import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UsersAdmin from '../UsersAdmin';

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useUsers: vi.fn(),
  useUserStats: vi.fn(),
  useCreateUser: vi.fn(),
  useUpdateUser: vi.fn(),
  useResetUserPassword: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  resetPassword: vi.fn(),
  refetch: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth: mocks.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock('../../hooks/useUsers', () => ({
  useUsers: mocks.useUsers,
  useUserStats: mocks.useUserStats,
  useCreateUser: mocks.useCreateUser,
  useUpdateUser: mocks.useUpdateUser,
  useResetUserPassword: mocks.useResetUserPassword,
}));

const account = (id, full_name, role, extra = {}) => ({
  id,
  full_name,
  email: `compte${id}@example.com`,
  role,
  is_active: true,
  can_import: false,
  must_change_password: false,
  ...extra,
});
const USERS = [
  account(1, 'Awa Ndjock', 'admin'),
  account(2, 'Paul Mbarga', 'supervisor', { can_import: true }),
  account(3, 'Jean Eto', 'operator', { must_change_password: true }),
  account(4, 'Marie Fotso', 'viewer', { is_active: false }),
];

function asUser(permissions = ['users:read', 'users:create', 'users:update'], id = 1) {
  mocks.useAuth.mockReturnValue({ user: { id }, can: (permission) => permissions.includes(permission) });
}

function mockList({ users = USERS, total = users.length, ...state } = {}) {
  mocks.useUsers.mockReturnValue({
    data: { users, pagination: { page: 1, limit: 10, total, totalPages: Math.ceil(total / 10) } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: mocks.refetch,
    ...state,
  });
}

function LocationDisplay() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPage(path = '/admin/users') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/admin/users"
          element={
            <>
              <UsersAdmin />
              <LocationDisplay />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const STATS = { total: 4, active: 3, inactive: 1, temporary_password: 1, import_delegated: 1, by_role: { admin: 1, supervisor: 1, operator: 1, viewer: 1 } };

const row = (name) => screen.getAllByRole('row').find((r) => r.textContent.includes(name));
const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  asUser();
  mockList();
  mocks.useUserStats.mockReturnValue({ data: STATS, isLoading: false, isError: false, refetch: vi.fn() });
  mocks.useCreateUser.mockReturnValue({ mutateAsync: mocks.createUser, isPending: false });
  mocks.useUpdateUser.mockReturnValue({ mutateAsync: mocks.updateUser, mutate: mocks.updateUser, isPending: false });
  mocks.useResetUserPassword.mockReturnValue({ mutateAsync: mocks.resetPassword, isPending: false });
});

describe('UsersAdmin — liste', () => {
  it('lists the accounts with role, delegation, status and temporary password, in words', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Comptes utilisateurs' })).toBeInTheDocument();
    expect(screen.getByText('4 comptes')).toBeInTheDocument();
    expect(row('Paul Mbarga')).toHaveTextContent('Superviseur');
    expect(row('Paul Mbarga')).toHaveTextContent('Import délégué');
    expect(row('Jean Eto')).toHaveTextContent('Mot de passe temporaire');
    expect(row('Marie Fotso')).toHaveTextContent('Désactivé');
    expect(row('Awa Ndjock')).toHaveTextContent('Actif');
  });

  it('marks the logged-in account and offers neither deactivation nor role change on it', () => {
    renderPage();

    expect(row('Awa Ndjock')).toHaveTextContent('(vous)');
    expect(within(row('Awa Ndjock')).queryByRole('button', { name: /Désactiver/ })).not.toBeInTheDocument();
    expect(within(row('Paul Mbarga')).getByRole('button', { name: 'Désactiver le compte de Paul Mbarga' })).toBeInTheDocument();
  });

  it('filters by role through the URL (shareable view), back to page 1', async () => {
    const user = userEvent.setup();
    renderPage('/admin/users?page=3');

    await user.selectOptions(screen.getByLabelText('Rôle'), 'viewer');

    expect(location()).toBe('/admin/users?role=viewer');
    expect(mocks.useUsers).toHaveBeenLastCalledWith({ role: 'viewer', page: 1, limit: 10 });
  });

  it('searches a name or an e-mail', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Recherche'), 'awa');

    // Recherche envoyée 300 ms après la dernière frappe, comme dans les autres listes.
    await waitFor(() => expect(location()).toBe('/admin/users?search=awa'));
    expect(mocks.useUsers).toHaveBeenLastCalledWith({ search: 'awa', page: 1, limit: 10 });
  });

  it('shows an empty state and the API error with a retry button', async () => {
    const user = userEvent.setup();
    mockList({ users: [] });
    const { unmount } = renderPage('/admin/users?role=viewer');
    expect(screen.getByText('Aucun compte ne correspond à ces filtres. Essayez un autre nom, un autre rôle ou un autre statut.')).toBeInTheDocument();
    unmount();

    mockList({ isError: true, error: new Error('Erreur interne du serveur.') });
    renderPage();
    expect(screen.getByText('Erreur interne du serveur.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(mocks.refetch).toHaveBeenCalled();
  });
});

describe('UsersAdmin — cartes de filtrage', () => {
  const card = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

  it('shows the real counters of every account, with useful hints', () => {
    renderPage();

    const cards = within(screen.getByRole('region', { name: 'Indicateurs des comptes' }));
    expect(cards.getByRole('button', { name: /^Total/ })).toHaveTextContent('41 avec import délégué');
    expect(cards.getByRole('button', { name: /^Actifs/ })).toHaveTextContent('375 % des comptes');
    expect(cards.getByRole('button', { name: /^Désactivés/ })).toHaveTextContent('1Ne peuvent plus se connecter');
    expect(cards.getByRole('button', { name: /^Mot de passe temporaire/ })).toHaveTextContent('1À changer à la connexion');
  });

  it('filters by status from a card, combined with the temporary passwords and the role', async () => {
    const user = userEvent.setup();
    renderPage('/admin/users?role=operator');

    await user.click(card('Actifs'));
    await user.click(card('Mot de passe temporaire'));

    expect(location()).toBe('/admin/users?role=operator&is_active=true&mot_de_passe=temporaire');
    expect(mocks.useUsers).toHaveBeenLastCalledWith({ role: 'operator', is_active: 'true', must_change_password: true, page: 1, limit: 10 });
    expect(card('Actifs')).toHaveAttribute('aria-pressed', 'true');
    expect(card('Total')).toHaveAttribute('aria-pressed', 'false');
  });

  it('removes a card filter when pressed again, or every status with « Total »', async () => {
    const user = userEvent.setup();
    renderPage('/admin/users?is_active=false&mot_de_passe=temporaire&role=viewer');

    await user.click(card('Désactivés'));
    expect(location()).toBe('/admin/users?mot_de_passe=temporaire&role=viewer');

    await user.click(card('Total'));
    expect(location()).toBe('/admin/users?role=viewer');
  });

  it('keeps the list usable when the counters fail, with a retry', () => {
    mocks.useUserStats.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch: vi.fn() });
    renderPage();

    expect(screen.getByText('Indicateurs indisponibles pour le moment.')).toBeInTheDocument();
    expect(row('Paul Mbarga')).toBeTruthy();
  });
});

describe('UsersAdmin — superviseur (lecture seule)', () => {
  it('sees the list without any action', () => {
    asUser(['users:read'], 2);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau compte' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Modifier le compte|Désactiver le compte|Réactiver le compte|Réinitialiser le mot de passe)/ })).not.toBeInTheDocument();
  });
});

describe('UsersAdmin — création', () => {
  async function openCreate(user) {
    await user.click(screen.getByRole('button', { name: 'Nouveau compte' }));
    return screen.getByRole('dialog', { name: 'Nouveau compte' });
  }

  it('explains each role and only offers the import delegation to a supervisor', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openCreate(user);

    const roles = within(dialog).getByRole('radiogroup', { name: 'Rôle' });
    expect(within(roles).getAllByRole('radio')).toHaveLength(4);
    expect(within(roles).getByRole('radio', { name: /Lecteur/ })).toHaveAccessibleDescription(/ne modifie rien/);
    expect(within(dialog).queryByLabelText(/Autoriser l’import Excel/)).not.toBeInTheDocument();

    await user.click(within(roles).getByRole('radio', { name: /Superviseur/ }));
    expect(within(dialog).getByLabelText(/Autoriser l’import Excel/)).toBeInTheDocument();
  });

  it('checks the fields before sending', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openCreate(user);

    await user.click(within(dialog).getByRole('button', { name: 'Créer le compte' }));

    expect(within(dialog).getByText('Le nom complet est requis.')).toBeInTheDocument();
    expect(within(dialog).getByText("L'adresse e-mail est requise.")).toBeInTheDocument();
    expect(within(dialog).getByText('Choisissez un rôle.')).toBeInTheDocument();
    expect(within(dialog).getByText('Le mot de passe temporaire doit contenir au moins 12 caractères.')).toBeInTheDocument();
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('generates a strong temporary password on demand', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openCreate(user);

    await user.click(within(dialog).getByRole('button', { name: 'Générer' }));

    expect(within(dialog).getByLabelText('Mot de passe temporaire').value).toHaveLength(16);
    expect(within(dialog).getByText('Robustesse : Excellent')).toBeInTheDocument();
  });

  it('creates the account, then shows the password to hand over, with a copy button', async () => {
    const user = userEvent.setup();
    mocks.createUser.mockResolvedValue(account(9, 'Nadia Kotto', 'supervisor', { can_import: true, must_change_password: true }));
    renderPage();
    const dialog = await openCreate(user);

    await user.type(within(dialog).getByLabelText('Nom complet'), '  Nadia Kotto ');
    await user.type(within(dialog).getByLabelText('Adresse e-mail'), 'Nadia.Kotto@Example.com');
    await user.click(within(dialog).getByRole('radio', { name: /Superviseur/ }));
    await user.click(within(dialog).getByLabelText(/Autoriser l’import Excel/));
    await user.type(within(dialog).getByLabelText('Mot de passe temporaire'), 'Temporaire-2026!');
    await user.click(within(dialog).getByRole('button', { name: 'Créer le compte' }));

    expect(mocks.createUser).toHaveBeenCalledWith({
      full_name: 'Nadia Kotto',
      email: 'nadia.kotto@example.com',
      role: 'supervisor',
      can_import: true,
      temporary_password: 'Temporaire-2026!',
    });
    const done = await screen.findByRole('dialog', { name: 'Compte créé' });
    expect(done).toHaveTextContent('Nadia Kotto');
    // Champ en lecture seule : sélectionnable en un clic pour une copie manuelle.
    expect(within(done).getByLabelText('Mot de passe temporaire')).toHaveValue('Temporaire-2026!');
    expect(within(done).getByLabelText('Mot de passe temporaire')).toHaveAttribute('readonly');
    expect(within(done).getByRole('button', { name: 'Copier le mot de passe' })).toBeInTheDocument();

    await user.click(within(done).getByRole('button', { name: 'Terminer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('puts « email already used » under the email field', async () => {
    const user = userEvent.setup();
    mocks.createUser.mockRejectedValue(Object.assign(new Error('Cet email est déjà utilisé.'), { status: 409 }));
    renderPage();
    const dialog = await openCreate(user);

    await user.type(within(dialog).getByLabelText('Nom complet'), 'Nadia Kotto');
    await user.type(within(dialog).getByLabelText('Adresse e-mail'), 'compte2@example.com');
    await user.click(within(dialog).getByRole('radio', { name: /Lecteur/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Générer' }));
    await user.click(within(dialog).getByRole('button', { name: 'Créer le compte' }));

    expect(await within(dialog).findByText('Cet email est déjà utilisé.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Adresse e-mail')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('UsersAdmin — modification', () => {
  it('changes a role and drops the delegation when the account stops being supervisor', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockResolvedValue({});
    renderPage();

    await user.click(within(row('Paul Mbarga')).getByRole('button', { name: 'Modifier le compte de Paul Mbarga' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });
    expect(within(dialog).getByLabelText(/Autoriser l’import Excel/)).toBeChecked();

    await user.click(within(dialog).getByRole('radio', { name: /Opérateur/ }));
    expect(within(dialog).queryByLabelText(/Autoriser l’import Excel/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(mocks.updateUser).toHaveBeenCalledWith({ id: 2, data: { role: 'operator', can_import: false }, successMessage: 'Compte de Paul Mbarga mis à jour.' });
  });

  it('lets the admin correct the e-mail of an account: normalised, and sent alone', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockResolvedValue({});
    renderPage();

    await user.click(within(row('Jean Eto')).getByRole('button', { name: 'Modifier le compte de Jean Eto' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });
    const email = within(dialog).getByLabelText('Adresse e-mail');
    expect(email).toHaveValue('compte3@example.com');

    await user.clear(email);
    await user.type(email, '  Jean.Eto@Sobro.CM ');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(mocks.updateUser).toHaveBeenCalledWith({ id: 3, data: { email: 'jean.eto@sobro.cm' }, successMessage: 'Compte de Jean Eto mis à jour.' });
  });

  it('refuses a malformed e-mail under the field, without calling the server', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(row('Jean Eto')).getByRole('button', { name: 'Modifier le compte de Jean Eto' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });
    const email = within(dialog).getByLabelText('Adresse e-mail');
    await user.clear(email);
    await user.type(email, 'jean@sobro');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText("L'adresse e-mail n'est pas valide.")).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('puts the server refusal (address already used) under the e-mail field', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockRejectedValue(new Error('Cet email est déjà utilisé.'));
    renderPage();

    await user.click(within(row('Jean Eto')).getByRole('button', { name: 'Modifier le compte de Jean Eto' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });
    const email = within(dialog).getByLabelText('Adresse e-mail');
    await user.clear(email);
    await user.type(email, 'compte1@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('Cet email est déjà utilisé.')).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
  });

  it('on one\'s own account, the role cannot be changed (explained)', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(row('Awa Ndjock')).getByRole('button', { name: 'Modifier le compte de Awa Ndjock' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });

    within(dialog).getAllByRole('radio').forEach((radio) => expect(radio).toBeDisabled());
    expect(within(dialog).getByText('Vous ne pouvez pas modifier votre propre rôle.')).toBeInTheDocument();
  });

  it('sends nothing when nothing changed', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(row('Jean Eto')).getByRole('button', { name: 'Modifier le compte de Jean Eto' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le compte' });

    expect(within(dialog).getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  });
});

describe('UsersAdmin — mot de passe et statut', () => {
  it('resets a password with a generated one, shown once to hand over', async () => {
    const user = userEvent.setup();
    mocks.resetPassword.mockResolvedValue(account(3, 'Jean Eto', 'operator', { must_change_password: true }));
    renderPage();

    await user.click(within(row('Jean Eto')).getByRole('button', { name: 'Réinitialiser le mot de passe de Jean Eto' }));
    const dialog = screen.getByRole('dialog', { name: 'Réinitialiser le mot de passe' });
    const generated = within(dialog).getByLabelText('Mot de passe temporaire').value;
    expect(generated).toHaveLength(16);

    await user.click(within(dialog).getByRole('button', { name: 'Réinitialiser' }));

    expect(mocks.resetPassword).toHaveBeenCalledWith({ id: 3, temporaryPassword: generated });
    const done = await screen.findByRole('dialog', { name: 'Mot de passe réinitialisé' });
    expect(within(done).getByLabelText('Mot de passe temporaire')).toHaveValue(generated);
  });

  it('deactivates after confirmation, and shows the « last admin » refusal in the dialog', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockRejectedValueOnce(new Error("Impossible : c'est le dernier administrateur actif."));
    renderPage();

    await user.click(within(row('Paul Mbarga')).getByRole('button', { name: 'Désactiver le compte de Paul Mbarga' }));
    const dialog = screen.getByRole('dialog', { name: 'Désactiver le compte ?' });
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining('Paul Mbarga'));

    await user.click(within(dialog).getByRole('button', { name: 'Désactiver' }));
    expect(mocks.updateUser).toHaveBeenCalledWith({ id: 2, data: { is_active: false }, successMessage: 'Compte de Paul Mbarga désactivé.' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('dernier administrateur actif');

    mocks.updateUser.mockResolvedValueOnce({});
    await user.click(within(dialog).getByRole('button', { name: 'Désactiver' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reactivates a deactivated account in one click', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockResolvedValue({});
    renderPage();

    await user.click(within(row('Marie Fotso')).getByRole('button', { name: 'Réactiver le compte de Marie Fotso' }));

    expect(mocks.updateUser).toHaveBeenCalledWith({ id: 4, data: { is_active: true }, successMessage: 'Compte de Marie Fotso réactivé.' });
  });

  it('reports a failed reactivation in a toast', async () => {
    const user = userEvent.setup();
    mocks.updateUser.mockRejectedValue(new Error('Erreur interne du serveur.'));
    renderPage();

    await user.click(within(row('Marie Fotso')).getByRole('button', { name: 'Réactiver le compte de Marie Fotso' }));

    expect(mocks.showToast).toHaveBeenCalledWith('Erreur interne du serveur.', 'error');
  });
});

describe('UsersAdmin — mobile (cartes)', () => {
  const cards = () => within(screen.getByRole('list', { name: 'Comptes' })).getAllByRole('listitem');
  const card = (name) => cards().find((item) => item.textContent.includes(name));

  it('shows one compact card per account: identity, role, status and delegation in words', () => {
    renderPage();

    expect(cards()).toHaveLength(4);
    expect(card('Awa Ndjock')).toHaveTextContent('(vous)');
    expect(card('Awa Ndjock')).toHaveTextContent('compte1@example.com');
    expect(card('Paul Mbarga')).toHaveTextContent('Superviseur');
    expect(card('Paul Mbarga')).toHaveTextContent('Import délégué');
    expect(card('Jean Eto')).toHaveTextContent('Mot de passe temporaire');
    expect(card('Marie Fotso')).toHaveTextContent('Désactivé');
  });

  it('offers the actions of each account, never deactivating oneself', () => {
    renderPage();

    const names = (name) => within(card(name)).getAllByRole('button').map((button) => button.getAttribute('aria-label'));
    expect(names('Awa Ndjock')).toEqual(['Modifier le compte de Awa Ndjock', 'Réinitialiser le mot de passe de Awa Ndjock']);
    expect(names('Paul Mbarga')).toContain('Désactiver le compte de Paul Mbarga');
    expect(names('Marie Fotso')).toContain('Réactiver le compte de Marie Fotso');
  });

  it('opens the same dialogs as the table', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(within(card('Paul Mbarga')).getByRole('button', { name: 'Désactiver le compte de Paul Mbarga' }));

    expect(screen.getByRole('dialog', { name: 'Désactiver le compte ?' })).toBeInTheDocument();
  });

  it('reactivates from a card, once even on a double tap', async () => {
    const user = userEvent.setup();
    mocks.useUpdateUser.mockReturnValue({ mutateAsync: mocks.updateUser, isPending: true });
    renderPage();

    await user.click(within(card('Marie Fotso')).getByRole('button', { name: 'Réactiver le compte de Marie Fotso' }));

    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('shows no action to a read-only profile', () => {
    asUser(['users:read'], 2);
    renderPage();

    expect(within(card('Paul Mbarga')).queryAllByRole('button')).toHaveLength(0);
  });

  it('shows a skeleton while loading, never an empty list', () => {
    mockList({ users: [], isLoading: true });
    renderPage();

    expect(screen.getByRole('status', { name: 'Chargement des comptes' })).toBeInTheDocument();
    expect(screen.queryByText(/Aucun compte ne correspond/)).not.toBeInTheDocument();
  });

  it('offers to clear the filters that hide every account', async () => {
    const user = userEvent.setup();
    mockList({ users: [] });
    renderPage('/admin/users?role=viewer&is_active=false');

    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }));

    expect(location()).toBe('/admin/users');
  });
});

describe('UsersAdmin — URL nettoyée', () => {
  it('never sends a value that would cause a 400 (hand-edited URL)', () => {
    renderPage('/admin/users?role=pirate&is_active=peut-etre&mot_de_passe=oui&limit=7&page=-3');

    expect(mocks.useUsers).toHaveBeenLastCalledWith({ page: 1, limit: 10 });
    expect(screen.getByLabelText('Rôle')).toHaveValue('');
  });
});
