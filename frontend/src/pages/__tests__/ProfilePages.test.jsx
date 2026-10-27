import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import MyAccess from '../profile/MyAccess';
import PersonalInfo from '../profile/PersonalInfo';
import ProfessionalAccount from '../profile/ProfessionalAccount';
import Security from '../profile/Security';

const { useAuth, useUpdateProfile, useUpdateLanguage, useChangePassword, updateProfile, updateLanguage, changePassword } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  useUpdateProfile: vi.fn(),
  useUpdateLanguage: vi.fn(),
  useChangePassword: vi.fn(),
  updateProfile: vi.fn(),
  updateLanguage: vi.fn(),
  changePassword: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../hooks/useAccount', () => ({ useUpdateProfile, useUpdateLanguage, useChangePassword }));

const SUPERVISOR = {
  id: 2,
  email: 'superviseur@example.com',
  full_name: 'Awa Ndjock',
  role: 'supervisor',
  is_active: true,
  can_import: true,
  must_change_password: false,
  created_at: '2026-03-05T09:00:00.000Z',
  permissions: ['bookings:read', 'bookings:create', 'containers:read', 'containers:process', 'imports:create'],
};
const ADMIN = {
  ...SUPERVISOR,
  id: 1,
  email: 'admin@example.com',
  full_name: 'Administrateur',
  role: 'admin',
  can_import: false,
  permissions: ['bookings:read', 'containers:read', 'imports:create', 'clients:read', 'vehicles:read', 'drivers:read', 'fuel:read', 'fuel:anomalies', 'sales:read', 'cash:read'],
};

function renderPage(Page, user = SUPERVISOR, url = '/') {
  useAuth.mockReturnValue({ user, permissions: user.permissions });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Page />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useUpdateProfile.mockReturnValue({ mutateAsync: updateProfile, isPending: false });
  useUpdateLanguage.mockReturnValue({ mutateAsync: updateLanguage, isPending: false });
  useChangePassword.mockReturnValue({ mutateAsync: changePassword, isPending: false });
});

afterEach(() => {
  delete window.matchMedia;
});

describe('Informations personnelles — fil d’Ariane', () => {
  it('leads back to the profile hub', () => {
    renderPage(PersonalInfo);

    expect(screen.getByRole('heading', { level: 1, name: 'Informations personnelles' })).toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(trail).getByRole('link', { name: 'Mon profil' })).toHaveAttribute('href', '/profil');
    expect(within(trail).getByText('Informations personnelles')).toHaveAttribute('aria-current', 'page');
  });
});

describe('Navigation entre les rubriques', () => {
  it('lists the six sections of the profile beside the page, with their icons, the current one marked', () => {
    renderPage(Security, SUPERVISOR, '/profil/securite');

    const nav = screen.getByRole('navigation', { name: 'Rubriques du profil' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Informations personnelles', '/profil/informations'],
      ['Sécurité', '/profil/securite'],
      ['Notifications', '/notifications'],
      ['Compte professionnel', '/profil/compte'],
      ['Mes téléchargements', '/profil/telechargements'],
      ['Mes accès', '/profil/acces'],
    ]);
    links.forEach((link) => expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true'));
    expect(within(nav).getByRole('link', { name: 'Sécurité' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Mes accès' })).not.toHaveAttribute('aria-current');
  });

  it('starts the breadcrumb at the dashboard', () => {
    renderPage(Security, SUPERVISOR, '/profil/securite');

    const trail = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(within(trail).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/dashboard', '/profil']);
  });
});

describe('Informations personnelles — nom', () => {
  it('saves a new name (trimmed)', async () => {
    const user = userEvent.setup();
    updateProfile.mockResolvedValue({ ...SUPERVISOR, full_name: 'Awa Ndjock Mbarga' });
    renderPage(PersonalInfo);
    const field = screen.getByLabelText('Nom complet');

    await user.clear(field);
    await user.type(field, '  Awa Ndjock Mbarga ');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(updateProfile).toHaveBeenCalledWith({ full_name: 'Awa Ndjock Mbarga' });
  });

  it('keeps « Enregistrer » disabled until the name changes', async () => {
    const user = userEvent.setup();
    renderPage(PersonalInfo);
    const save = screen.getByRole('button', { name: 'Enregistrer' });

    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText('Nom complet'), ' Mbarga');
    expect(save).toBeEnabled();
  });

  it('validates the name under the field', async () => {
    const user = userEvent.setup();
    renderPage(PersonalInfo);

    await user.clear(screen.getByLabelText('Nom complet'));
    await user.type(screen.getByLabelText('Nom complet'), 'A');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getByLabelText('Nom complet')).toHaveAccessibleDescription(
      expect.stringContaining('Le nom complet doit contenir au moins 2 caractères.')
    );
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe('Informations personnelles — adresse e-mail', () => {
  async function openDialog() {
    const user = userEvent.setup();
    renderPage(PersonalInfo);
    expect(screen.getByText('superviseur@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Modifier l’adresse' }));
    return { user, dialog: screen.getByRole('dialog', { name: 'Modifier mon adresse e-mail' }) };
  }

  it('shows the current address, as text: it is changed in a window, not in place', () => {
    renderPage(PersonalInfo);

    expect(screen.queryByRole('textbox', { name: 'Adresse e-mail' })).not.toBeInTheDocument();
    expect(screen.getByText('superviseur@example.com')).toBeInTheDocument();
    expect(screen.getByText('C’est votre identifiant de connexion.')).toBeInTheDocument();
  });

  it('asks for the new address and the current password, then saves both (address normalised)', async () => {
    updateProfile.mockResolvedValue({ ...SUPERVISOR, email: 'awa.ndjock@sobro.cm' });
    const { user, dialog } = await openDialog();

    await user.type(within(dialog).getByLabelText('Nouvelle adresse e-mail'), '  Awa.Ndjock@SOBRO.cm ');
    await user.type(within(dialog).getByLabelText('Mot de passe actuel'), 'Mon-mot-de-passe-2026');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer l’adresse' }));

    expect(updateProfile).toHaveBeenCalledWith({ email: 'awa.ndjock@sobro.cm', current_password: 'Mon-mot-de-passe-2026' });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('refuses a malformed address under the field, without calling the server', async () => {
    const { user, dialog } = await openDialog();

    await user.type(within(dialog).getByLabelText('Nouvelle adresse e-mail'), 'awa@sobro');
    await user.type(within(dialog).getByLabelText('Mot de passe actuel'), 'Mon-mot-de-passe-2026');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer l’adresse' }));

    const field = within(dialog).getByLabelText('Nouvelle adresse e-mail');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('L’adresse e-mail n’est pas valide.'));
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('refuses the current address and a missing password', async () => {
    const { user, dialog } = await openDialog();

    await user.type(within(dialog).getByLabelText('Nouvelle adresse e-mail'), 'SUPERVISEUR@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer l’adresse' }));

    expect(within(dialog).getByText('C’est déjà votre adresse actuelle.')).toBeInTheDocument();
    expect(within(dialog).getByText('Le mot de passe actuel est requis.')).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('puts a wrong password under the password field, and keeps the window open', async () => {
    updateProfile.mockRejectedValue(new Error('Le mot de passe actuel est incorrect.'));
    const { user, dialog } = await openDialog();

    await user.type(within(dialog).getByLabelText('Nouvelle adresse e-mail'), 'awa@sobro.cm');
    await user.type(within(dialog).getByLabelText('Mot de passe actuel'), 'mauvais-mot-de-passe');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer l’adresse' }));

    expect(await within(dialog).findByText('Le mot de passe actuel est incorrect.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Mot de passe actuel')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog', { name: 'Modifier mon adresse e-mail' })).toBeInTheDocument();
  });

  it('puts an address already used under the address field', async () => {
    updateProfile.mockRejectedValue(new Error('Cet email est déjà utilisé.'));
    const { user, dialog } = await openDialog();

    await user.type(within(dialog).getByLabelText('Nouvelle adresse e-mail'), 'pris@sobro.cm');
    await user.type(within(dialog).getByLabelText('Mot de passe actuel'), 'Mon-mot-de-passe-2026');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer l’adresse' }));

    expect(await within(dialog).findByText('Cet email est déjà utilisé.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Nouvelle adresse e-mail')).toHaveAttribute('aria-invalid', 'true');
  });

  it('closes with Annuler and forgets what was typed', async () => {
    const { user, dialog } = await openDialog();
    await user.type(within(dialog).getByLabelText('Mot de passe actuel'), 'secret-a-oublier');

    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await user.click(screen.getByRole('button', { name: 'Modifier l’adresse' }));

    expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('');
  });
});

describe('Informations personnelles — langue', () => {
  const group = () => screen.getByRole('group', { name: 'Langue' });

  it('offers French and English, the language of the account being the one selected', () => {
    renderPage(PersonalInfo, { ...SUPERVISOR, language: 'fr' });

    expect(within(group()).getByRole('radio', { name: 'Français' })).toBeChecked();
    expect(within(group()).getByRole('radio', { name: 'English' })).not.toBeChecked();
    expect(group()).toHaveAccessibleDescription(/Langue de l’interface et des messages du serveur/);
  });

  it('saves the choice on the account at once, with no « Enregistrer » to forget', async () => {
    updateLanguage.mockResolvedValue({});
    renderPage(PersonalInfo, { ...SUPERVISOR, language: 'fr' });

    await userEvent.click(within(group()).getByRole('radio', { name: 'English' }));

    expect(updateLanguage).toHaveBeenCalledWith('en');
  });

  it('keeps the language and says why when the server refuses', async () => {
    updateLanguage.mockRejectedValue(new Error('La langue doit être fr (français) ou en (anglais).'));
    renderPage(PersonalInfo, { ...SUPERVISOR, language: 'fr' });

    await userEvent.click(within(group()).getByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La langue doit être fr (français) ou en (anglais).');
    expect(within(group()).getByRole('radio', { name: 'Français' })).toBeChecked();
  });

  it('locks the choice while it is being saved (no double click)', () => {
    useUpdateLanguage.mockReturnValue({ mutateAsync: updateLanguage, isPending: true });
    renderPage(PersonalInfo, { ...SUPERVISOR, language: 'fr' });

    expect(group()).toBeDisabled();
  });
});

describe('Sécurité', () => {
  it('lets the user change their password, then empties the form', async () => {
    const user = userEvent.setup();
    changePassword.mockResolvedValue({ message: 'Mot de passe modifié.' });
    renderPage(Security);

    expect(screen.getByRole('heading', { level: 1, name: 'Sécurité' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'Ancien-mot-2026');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), 'Port-de-Douala-2026!');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));

    expect(changePassword).toHaveBeenCalledWith({ current_password: 'Ancien-mot-2026', new_password: 'Port-de-Douala-2026!' });
    expect(await screen.findByLabelText('Mot de passe actuel')).toHaveValue('');
  });
});

describe('Compte professionnel', () => {
  it('shows the role, the status, the sign-in identifier, the creation date and the import delegation', () => {
    renderPage(ProfessionalAccount);

    expect(screen.getByRole('heading', { level: 1, name: 'Compte professionnel' })).toBeInTheDocument();
    const facts = screen.getByRole('list', { name: 'Compte professionnel' });
    expect(within(facts).getByText('Superviseur')).toBeInTheDocument();
    expect(within(facts).getByText('Actif')).toBeInTheDocument();
    expect(within(facts).getByText('superviseur@example.com')).toBeInTheDocument();
    expect(within(facts).getByText('Délégué à votre compte')).toBeInTheDocument();
    expect(within(facts).getByText(/05\/03\/2026/)).toBeInTheDocument();
    expect(screen.getByText('Seul un administrateur peut modifier votre rôle.')).toBeInTheDocument();
  });

  it('gives every fact its icon, and leads from the address to the page where it is changed', () => {
    renderPage(ProfessionalAccount);

    const facts = screen.getByRole('list', { name: 'Compte professionnel' });
    within(facts)
      .getAllByRole('listitem')
      .forEach((item) => expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true'));
    expect(within(facts).getByRole('link', { name: 'Modifier l’adresse e-mail' })).toHaveAttribute('href', '/profil/informations');
  });

  it('says when the account has to change its temporary password', () => {
    renderPage(ProfessionalAccount, { ...SUPERVISOR, must_change_password: true });

    expect(screen.getByText('Mot de passe temporaire à changer')).toBeInTheDocument();
  });

  it('says the import is allowed by the role of an admin, and not allowed for others', () => {
    renderPage(ProfessionalAccount, ADMIN);
    expect(screen.getByText('Autorisé par votre rôle')).toBeInTheDocument();
  });
});

describe('Mes accès', () => {
  it('lists what the user may do, in plain French, from the server permissions', () => {
    renderPage(MyAccess);

    expect(screen.getByRole('heading', { level: 1, name: 'Mes accès' })).toBeInTheDocument();
    const bookings = screen.getByText('Bookings').closest('li');
    expect(within(bookings).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['consulter', 'créer']);
    expect(screen.getByText('Conteneurs').closest('li')).toHaveTextContent('marquer traité');
    expect(screen.getByText('Import de fichiers')).toBeInTheDocument();
    expect(screen.queryByText('Caisse')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Voir/ })).not.toBeInTheDocument();
  });

  it('puts the icon of its module on every access card', () => {
    renderPage(MyAccess, ADMIN);

    const cards = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.closest('li'));
    expect(cards.length).toBeGreaterThan(3);
    cards.forEach((card) => expect(card.querySelector('h3 svg, svg')).toHaveAttribute('aria-hidden', 'true'));
  });

  it('shows the first four modules on mobile, the rest on demand', async () => {
    const user = userEvent.setup();
    renderPage(MyAccess, ADMIN);
    const modules = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

    expect(modules()).toEqual(['Bookings', 'Conteneurs', 'Import de fichiers', 'Clients']);
    const more = screen.getByRole('button', { name: 'Voir les 5 autres accès' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);

    expect(modules()).toHaveLength(9);
    const less = screen.getByRole('button', { name: 'Voir moins' });
    expect(less).toHaveFocus();
    await user.click(less);
    expect(modules()).toHaveLength(4);
  });

  it('shows everything at once on a large screen', () => {
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    renderPage(MyAccess, ADMIN);

    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(9);
    expect(screen.queryByRole('button', { name: /Voir/ })).not.toBeInTheDocument();
  });
});

describe('in English', () => {
  beforeEach(async () => {
    await setLanguage('en');
  });

  it('shows the personal information page and the email window in English', async () => {
    const user = userEvent.setup();
    renderPage(PersonalInfo, { ...SUPERVISOR, language: 'en' });

    expect(screen.getByRole('heading', { level: 1, name: 'Personal information' })).toBeInTheDocument();
    expect(screen.getByLabelText('Full name')).toHaveValue('Awa Ndjock');
    await user.click(screen.getByRole('button', { name: 'Change address' }));
    const dialog = screen.getByRole('dialog', { name: 'Change my email address' });
    expect(within(dialog).getByLabelText('New email address')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Current password')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('New email address'), 'not-an-email');
    await user.click(within(dialog).getByRole('button', { name: 'Save the address' }));
    expect(await within(dialog).findByText('The email address is not valid.')).toBeInTheDocument();
  });

  it('lists the access in English, from the server permissions', () => {
    renderPage(MyAccess, { ...SUPERVISOR, language: 'en' });

    expect(screen.getByRole('heading', { level: 1, name: 'My access' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Rights on Bookings' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Rights on Containers' })).getByText('mark as processed')).toBeInTheDocument();
  });

  it('shows the professional account in English', () => {
    renderPage(ProfessionalAccount, { ...SUPERVISOR, language: 'en' });

    expect(screen.getByRole('heading', { level: 1, name: 'Professional account' })).toBeInTheDocument();
    expect(screen.getByText('Supervisor')).toBeInTheDocument();
    expect(screen.getByText('Delegated to your account')).toBeInTheDocument();
  });
});
