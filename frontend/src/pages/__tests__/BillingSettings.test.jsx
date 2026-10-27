import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import BillingSettings from '../BillingSettings';

const { useAuth, showToast, useSettings, useSettingHistory, saveMutateAsync, refetch } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  useSettings: vi.fn(),
  useSettingHistory: vi.fn(),
  saveMutateAsync: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useSettings,
  useSettingHistory,
  useSaveSetting: () => ({ mutateAsync: saveMutateAsync }),
}));

const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });
const ADMIN = ['settings:read', 'settings:update'];
const SUPERVISOR = ['settings:read'];

const IDENTITY = {
  company_name: 'SOBRO SARL',
  legal_form: 'SARL',
  niu: 'M000000000000A',
  rccm: 'RC/DLA/0000/B/0000',
  address: 'Akwa, Douala',
  city: 'Douala',
  phone: '+237600000000',
  email: 'facturation@sobro.cm',
  bank_name: 'Banque à compléter',
  bank_account: 'CM21 00000',
  invoice_footer: 'Débours refacturés à l’identique.',
  is_example: true,
};

function settings(overrides = {}) {
  return {
    today: '2026-11-02',
    vat: { value: { base_rate_bp: 1750, additional_pct: 10 }, effective_from: '2026-01-01', effective_rate: 19.25, upcoming: null },
    alert_thresholds: { value: { unpaid_days: 30, missing_receipt_days: 7, caution_days: 60 }, effective_from: '2026-01-01', upcoming: null },
    legal_identity: { value: IDENTITY, effective_from: '2026-01-01', upcoming: null },
    billing_start_date: { value: { date: '2027-01-01' }, effective_from: '2026-01-01', upcoming: null, started: false },
    ...overrides,
  };
}

function mockSettings(state = {}) {
  useSettings.mockReturnValue({ data: settings(), isLoading: false, isError: false, error: null, refetch, ...state });
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <BillingSettings />
    </MemoryRouter>
  );

const compact = (element) => element.textContent.replace(/\s/g, ' ').replace(/ +/g, ' ');

beforeEach(() => {
  vi.clearAllMocks();
  asUser(ADMIN);
  mockSettings();
  useSettingHistory.mockReturnValue({ data: undefined, isLoading: false, isError: false });
  saveMutateAsync.mockResolvedValue({ id: 9 });
});

describe('BillingSettings — affichage', () => {
  it('shows the applied VAT rate, its breakdown and its effective date', () => {
    renderPage();

    const vat = screen.getByRole('region', { name: 'TVA' });
    expect(compact(vat)).toContain('19,25 %');
    expect(compact(vat)).toContain('17,5 % + 10 % de centimes additionnels communaux');
    expect(compact(vat)).toContain('En vigueur depuis le 1 janvier 2026');
  });

  it('shows the alert thresholds in days', () => {
    renderPage();

    const thresholds = screen.getByRole('region', { name: 'Seuils d’alerte' });
    expect(compact(thresholds)).toContain('30 jours');
    expect(compact(thresholds)).toContain('7 jours');
    expect(compact(thresholds)).toContain('60 jours');
  });

  it('warns that the legal identity is an example, and offers to replace it', () => {
    renderPage();

    expect(screen.getByText('Identité légale d’exemple')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saisir l’identité légale' })).toBeInTheDocument();
  });

  it('explains the test mode until the start date', () => {
    renderPage();

    expect(screen.getByText('Mode test jusqu’au 1 janvier 2027')).toBeInTheDocument();
  });

  it('announces a scheduled change', () => {
    mockSettings({
      data: settings({
        vat: {
          value: { base_rate_bp: 1750, additional_pct: 10 },
          effective_from: '2026-01-01',
          effective_rate: 19.25,
          upcoming: { value: { base_rate_bp: 1800, additional_pct: 10 }, effective_from: '2027-01-01', effective_rate: 19.8 },
        },
      }),
    });
    renderPage();

    expect(compact(screen.getByRole('region', { name: 'TVA' }))).toContain('Le 1 janvier 2027 : 19,8 %');
  });

  it('shows a skeleton while loading and an error with a retry', async () => {
    mockSettings({ data: undefined, isLoading: true });
    const { unmount } = renderPage();
    expect(screen.getByRole('status', { name: 'Chargement des paramètres' })).toBeInTheDocument();
    unmount();

    mockSettings({ data: undefined, isError: true, error: new Error('Serveur indisponible.') });
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur indisponible.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('BillingSettings — droits', () => {
  it('lets a supervisor read without any edit action', () => {
    asUser(SUPERVISOR);
    renderPage();

    expect(screen.getByText('Seul un administrateur peut modifier ces paramètres.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Modifier/ })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Saisir l’identité légale' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Historique/ }).length).toBe(4);
  });

  it('does not offer to move the start date once billing has started', () => {
    mockSettings({ data: settings({ billing_start_date: { value: { date: '2026-11-01' }, effective_from: '2026-01-01', upcoming: null, started: true } }) });
    renderPage();

    expect(screen.queryByRole('button', { name: 'Modifier : Démarrage' })).not.toBeInTheDocument();
    expect(screen.getByText('La facturation a démarré : cette date ne change plus.')).toBeInTheDocument();
  });
});

describe('BillingSettings — modification', () => {
  it('saves a new VAT version from the effective date, with a live preview of the applied rate', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Modifier : TVA' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : TVA' });
    const base = within(dialog).getByLabelText(/^Taux de base/);
    expect(base).toHaveValue('17,5');
    await userEvent.clear(base);
    await userEvent.type(base, '18');
    expect(compact(within(dialog).getByTestId('vat-preview'))).toContain('19,8 %');
    expect(within(dialog).getByLabelText(/^Date d’effet/)).toHaveValue('2026-11-02');
    await userEvent.clear(within(dialog).getByLabelText(/^Date d’effet/));
    await userEvent.type(within(dialog).getByLabelText(/^Date d’effet/), '2027-01-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(saveMutateAsync).toHaveBeenCalledWith({
      key: 'vat',
      value: { base_rate_bp: 1800, additional_pct: 10 },
      effectiveFrom: '2027-01-01',
    });
    expect(showToast).toHaveBeenCalledWith('Paramètre enregistré.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('refuses a rate with more than two decimals and a past effective date', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Modifier : TVA' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : TVA' });
    await userEvent.clear(within(dialog).getByLabelText(/^Taux de base/));
    await userEvent.type(within(dialog).getByLabelText(/^Taux de base/), '17,555');
    await userEvent.clear(within(dialog).getByLabelText(/^Date d’effet/));
    await userEvent.type(within(dialog).getByLabelText(/^Date d’effet/), '2026-10-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('Le taux de base doit être compris entre 0 et 100 %, avec deux décimales au plus.')).toBeInTheDocument();
    expect(within(dialog).getByText('La date d’effet ne peut pas être antérieure à aujourd’hui.')).toBeInTheDocument();
    expect(saveMutateAsync).not.toHaveBeenCalled();
  });

  it('saves the legal identity with a normalised NIU, never sending the example flag', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Saisir l’identité légale' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : Identité légale' });
    const niu = within(dialog).getByLabelText(/^NIU/);
    await userEvent.clear(niu);
    await userEvent.type(niu, 'm0123 4567 8901a');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    const call = saveMutateAsync.mock.calls[0][0];
    expect(call.key).toBe('legal_identity');
    expect(call.value.niu).toBe('M012345678901A');
    expect(call.value).not.toHaveProperty('is_example');
    expect(call.value.company_name).toBe('SOBRO SARL');
  });

  it('keeps the dialog open with the server refusal', async () => {
    saveMutateAsync.mockRejectedValue(new Error("La date d'effet ne peut pas être antérieure à aujourd'hui (2026-11-02)."));
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Modifier : Seuils d’alerte' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : Seuils d’alerte' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText("La date d'effet ne peut pas être antérieure à aujourd'hui (2026-11-02).")).toBeInTheDocument();
  });
});

describe('BillingSettings — historique', () => {
  it('lists every version with its author, the initial one being marked as such', async () => {
    useSettingHistory.mockReturnValue({
      data: [
        { id: 6, key: 'vat', value: { base_rate_bp: 1800, additional_pct: 10 }, effective_from: '2027-01-01', created_by_name: 'Awa Admin' },
        { id: 1, key: 'vat', value: { base_rate_bp: 1750, additional_pct: 10 }, effective_from: '2026-01-01', created_by_name: null },
      ],
      isLoading: false,
      isError: false,
    });
    renderPage();

    await userEvent.click(screen.getByRole('button', { name: 'Historique : TVA' }));
    const dialog = screen.getByRole('dialog', { name: 'Historique : TVA' });
    const items = within(dialog).getAllByRole('listitem');
    expect(compact(items[0])).toContain('19,8 %');
    expect(compact(items[0])).toContain('par Awa Admin');
    expect(compact(items[0])).toContain('Programmé');
    expect(compact(items[1])).toContain('Valeur initiale');
    expect(compact(items[1])).toContain('En vigueur');
  });
});

describe('BillingSettings — anglais', () => {
  it('shows its texts in English', async () => {
    await i18n.changeLanguage('en');
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Billing settings' })).toBeInTheDocument();
    expect(compact(screen.getByRole('region', { name: 'VAT' }))).toContain('19.25%');
  });
});

describe('BillingSettings — qualité de la saisie', () => {
  it('asks before abandoning a modified setting', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Modifier : TVA' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : TVA' });

    await userEvent.type(within(dialog).getByLabelText(/^Taux de base/), '5');
    await userEvent.keyboard('{Escape}');

    expect(within(dialog).getByText('Abandonner la saisie ?')).toBeInTheDocument();
  });
});

describe('BillingSettings — démarrage immédiat', () => {
  it('starts billing today when the admin chooses today', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Modifier : Démarrage' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : Démarrage' });
    const date = within(dialog).getByLabelText(/^Date de démarrage/);

    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-02');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(saveMutateAsync).toHaveBeenCalledWith({ key: 'billing_start_date', value: { date: '2026-11-02' }, effectiveFrom: '2026-11-02' });
  });

  it('refuses a start date in the past', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Modifier : Démarrage' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier : Démarrage' });
    const date = within(dialog).getByLabelText(/^Date de démarrage/);

    await userEvent.clear(date);
    await userEvent.type(date, '2026-11-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('La date de démarrage ne peut pas être antérieure à aujourd’hui.')).toBeInTheDocument();
    expect(saveMutateAsync).not.toHaveBeenCalled();
  });
});
