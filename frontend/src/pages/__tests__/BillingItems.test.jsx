import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import BillingItems from '../BillingItems';
import LocationProbe from '../../test/LocationProbe';

const { useAuth, showToast, useBillingItems, useAccounts, createMutateAsync, updateMutateAsync, deleteMutate, refetch } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  useBillingItems: vi.fn(),
  useAccounts: vi.fn(),
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  deleteMutate: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useBillingItems,
  useAccounts,
  useCreateBillingItem: () => ({ mutateAsync: createMutateAsync }),
  useUpdateBillingItem: () => ({ mutateAsync: updateMutateAsync }),
  useDeleteBillingItem: () => ({ mutate: deleteMutate, isPending: false }),
}));

const ADMIN = ['billing_items:read', 'billing_items:create', 'billing_items:update', 'billing_items:delete'];
const READER = ['billing_items:read'];
const asUser = (permissions) => useAuth.mockReturnValue({ can: (p) => permissions.includes(p) });

const ITEMS = [
  {
    id: 1,
    code: 'LIQUIDATION',
    label: 'Liquidation',
    nature: 'prestation',
    account_number: '706',
    allowed_receipt_types: [],
    default_price: 50000,
    active: true,
    locked_at: null,
  },
  {
    id: 2,
    code: 'REDEVANCE_PAK',
    label: 'Redevance PAK',
    nature: 'debours',
    account_number: '4711',
    allowed_receipt_types: ['recu_port'],
    default_price: null,
    active: true,
    locked_at: '2026-11-10T08:00:00Z',
  },
];

const ACCOUNTS = [
  { account_number: '706', name: 'Services vendus (transport, logistique)' },
  { account_number: '707', name: 'Produits accessoires' },
  { account_number: '4711', name: 'Débours pour le compte des clients' },
  { account_number: '275', name: 'Dépôts et cautionnements versés' },
  { account_number: '411', name: 'Clients' },
];

function mockList({ rows = ITEMS, ...state } = {}) {
  useBillingItems.mockReturnValue({
    data: { billing_items: rows, pagination: { page: 1, limit: 10, total: rows.length, totalPages: 1 }, counts: { total: 10, prestation: 4, debours: 5, caution: 1 } },
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch,
    ...state,
  });
}

function renderPage(entry = '/facturation/catalogue') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/facturation/catalogue"
          element={
            <>
              <BillingItems />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const compact = (element) => element.textContent.replace(/\s/g, '');

beforeEach(() => {
  vi.clearAllMocks();
  asUser(ADMIN);
  mockList();
  useAccounts.mockReturnValue({ data: ACCOUNTS, isLoading: false });
  createMutateAsync.mockImplementation(async (data) => ({ id: 30, ...data }));
  updateMutateAsync.mockImplementation(async ({ id, data }) => ({ ...ITEMS.find((i) => i.id === id), ...data }));
});

describe('BillingItems — liste', () => {
  it('shows each item with its nature, account, accepted documents, price and use', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Catalogue des libellés' })).toBeInTheDocument();
    expect(screen.getByText('2 libellés')).toBeInTheDocument();
    const list = screen.getByTestId('billing-items-results');
    expect(within(list).getAllByText('Prestation').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Débours').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Reçu du port').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Aucune : facturé par FORTRANS').length).toBeGreaterThan(0);
    expect(compact(list)).toContain('50000FCFA');
    expect(within(list).getAllByText('Saisi au dossier').length).toBeGreaterThan(0);
    expect(within(list).getAllByText('Utilisé').length).toBeGreaterThan(0);
  });

  it('reads clean filters from the URL', () => {
    renderPage('/facturation/catalogue?nature=autre&active=false&search=pak');

    expect(useBillingItems).toHaveBeenCalledWith({ search: 'pak', active: 'false', page: 1, limit: 10 });
  });

  it('filters by nature through the URL', async () => {
    renderPage();

    await userEvent.selectOptions(screen.getByLabelText('Nature'), 'caution');

    expect(screen.getByTestId('location')).toHaveTextContent('nature=caution');
  });

  it('shows the filter cards by nature with their counts, and applies one through the URL', async () => {
    renderPage();
    const cards = screen.getByRole('region', { name: 'Filtrer le catalogue par nature' });
    expect(within(cards).getByRole('button', { name: 'Tous : 10' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(cards).getByRole('button', { name: 'Prestations : 4 (40 % du total)' })).toBeInTheDocument();
    expect(within(cards).getByRole('button', { name: 'Cautions : 1 (10 % du total)' })).toBeInTheDocument();

    await userEvent.click(within(cards).getByRole('button', { name: /^Débours/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('nature=debours');
  });

  it('shows no action at all to a reader', () => {
    asUser(READER);
    renderPage();

    expect(screen.queryByRole('button', { name: 'Nouveau libellé' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^(Modifier|Supprimer) / })).toHaveLength(0);
  });

  it('says before trying that a used item cannot be deleted', () => {
    renderPage();

    const button = screen.getAllByRole('button', { name: 'Supprimer Redevance PAK' })[0];
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('Libellé déjà utilisé : désactivez-le plutôt que de le supprimer.').length).toBeGreaterThan(0);
  });
});

describe('BillingItems — création', () => {
  async function openCreate() {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau libellé' }));
    return screen.getByRole('dialog', { name: 'Nouveau libellé' });
  }

  it('creates a débours: only 47 accounts are offered, the only one is chosen, a document type is required', async () => {
    const dialog = await openCreate();

    await userEvent.type(within(dialog).getByLabelText(/^Code/), 'redevance_pad');
    await userEvent.type(within(dialog).getByLabelText(/^Libellé/), 'Redevance PAD');
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Débours/ }));
    const account = within(dialog).getByLabelText(/^Compte comptable/);
    expect(account).toHaveValue('4711');
    expect(within(account).queryByRole('option', { name: /^706/ })).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(dialog).findByText('Choisissez au moins un type de pièce.')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Reçu du port' }));
    await userEvent.type(within(dialog).getByLabelText(/^Prix par défaut/), '15 000');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(createMutateAsync).toHaveBeenCalledWith({
      code: 'REDEVANCE_PAD',
      label: 'Redevance PAD',
      nature: 'debours',
      account_number: '4711',
      allowed_receipt_types: ['recu_port'],
      default_price: 15000,
    });
    expect(showToast).toHaveBeenCalledWith('Libellé « Redevance PAD » créé.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('asks no document for a service, and offers the 70 accounts', async () => {
    const dialog = await openCreate();

    await userEvent.click(within(dialog).getByRole('radio', { name: /^Prestation/ }));

    expect(within(dialog).queryByRole('checkbox', { name: 'Reçu du port' })).not.toBeInTheDocument();
    const account = within(dialog).getByLabelText(/^Compte comptable/);
    expect(within(account).getByRole('option', { name: /^706/ })).toBeInTheDocument();
    expect(within(account).getByRole('option', { name: /^707/ })).toBeInTheDocument();
    expect(within(account).queryByRole('option', { name: /^4711/ })).not.toBeInTheDocument();
  });

  it('shows a duplicate label refused by the server under the label', async () => {
    createMutateAsync.mockRejectedValue(new Error('Le libellé « Liquidation » existe déjà.'));
    const dialog = await openCreate();

    await userEvent.type(within(dialog).getByLabelText(/^Code/), 'LIQ2');
    await userEvent.type(within(dialog).getByLabelText(/^Libellé/), 'liquidation');
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Prestation/ }));
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Compte comptable/), '706');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText('Le libellé « Liquidation » existe déjà.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Libellé/)).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('BillingItems — modification', () => {
  it('locks code, nature, account and documents of a used item and sends only the label', async () => {
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Modifier Redevance PAK' })[0]);
    const dialog = screen.getByRole('dialog', { name: 'Modifier le libellé' });
    expect(within(dialog).getByText(/Ce libellé a déjà servi/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Code/)).toBeDisabled();
    expect(within(dialog).getByRole('radio', { name: /^Débours/ })).toBeDisabled();
    expect(within(dialog).getByLabelText(/^Compte comptable/)).toBeDisabled();
    expect(within(dialog).getByRole('checkbox', { name: 'Reçu du port' })).toBeDisabled();

    const label = within(dialog).getByRole('textbox', { name: /^Libellé/ });
    await userEvent.clear(label);
    await userEvent.type(label, 'Redevance portuaire PAK');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({ id: 2, data: { label: 'Redevance portuaire PAK' } });
    expect(showToast).toHaveBeenCalledWith('Libellé « Redevance portuaire PAK » modifié.');
  });
});

describe('BillingItems — suppression', () => {
  it('deletes an item that was never used, after confirmation', async () => {
    deleteMutate.mockImplementation((id, { onSuccess }) => onSuccess());
    renderPage();

    await userEvent.click(screen.getAllByRole('button', { name: 'Supprimer Liquidation' })[0]);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Supprimer ce libellé ?' })).getByRole('button', { name: 'Supprimer' }));

    expect(deleteMutate).toHaveBeenCalledWith(1, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Libellé « Liquidation » supprimé.');
  });
});

describe('BillingItems — anglais', () => {
  it('shows its own texts in English', async () => {
    await i18n.changeLanguage('en');
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Item catalogue' })).toBeInTheDocument();
    expect(screen.getAllByText('Disbursement').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Port receipt').length).toBeGreaterThan(0);
  });
});

describe('BillingItems — qualité de la saisie', () => {
  it('summarises the errors after a failed submit and asks before abandoning', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau libellé' }));
    const dialog = screen.getByRole('dialog', { name: 'Nouveau libellé' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    const summary = await within(dialog).findByRole('alert', { name: '4 champs à corriger' });
    await waitFor(() => expect(summary).toHaveFocus());

    await userEvent.type(within(dialog).getByLabelText(/^Code/), 'X');
    await userEvent.keyboard('{Escape}');
    expect(within(dialog).getByRole('button', { name: 'Continuer la saisie' })).toHaveFocus();
  });
});
