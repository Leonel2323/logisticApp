import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import BillingLineDialog from '../billing/BillingLineDialog';

const { showToast, addMutateAsync, updateMutateAsync } = vi.hoisted(() => ({
  showToast: vi.fn(),
  addMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
}));

const ITEMS = [
  { id: 1, code: 'LIQUIDATION', label: 'Liquidation', nature: 'prestation', account_number: '706', allowed_receipt_types: [], default_price: 50000, active: true },
  { id: 2, code: 'DROITS_DOUANE', label: 'Droits de douane', nature: 'debours', account_number: '4711', allowed_receipt_types: ['quittance_tresor'], default_price: null, active: true },
  { id: 3, code: 'CAUTION', label: 'Caution conteneur', nature: 'caution', account_number: '275', allowed_receipt_types: ['recu_armateur'], default_price: null, active: true },
  { id: 4, code: 'ANCIEN', label: 'Ancien libellé', nature: 'debours', account_number: '4711', allowed_receipt_types: ['facture_tiers'], default_price: null, active: false },
];
const THIRD_PARTIES = [{ id: 7, code: 'TRESOR', name: 'Trésor public', active: true }];

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useBilling', () => ({
  useBillingItems: () => ({ data: { billing_items: ITEMS }, isLoading: false }),
  useThirdParties: () => ({ data: { third_parties: THIRD_PARTIES }, isFetching: false }),
  useAddFileLine: () => ({ mutateAsync: addMutateAsync }),
  useUpdateFileLine: () => ({ mutateAsync: updateMutateAsync }),
}));

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

function renderDialog(props = {}) {
  const onClose = vi.fn();
  render(<BillingLineDialog open fileId={4} group="prestation" onClose={onClose} {...props} />);
  return { onClose, dialog: screen.getByRole('dialog') };
}

async function chooseItem(name) {
  await userEvent.click(screen.getByRole('combobox', { name: /Libellé du catalogue/ }));
  await userEvent.click(screen.getByRole('option', { name: new RegExp(name) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  addMutateAsync.mockImplementation(async ({ data }) => ({ id: 30, label: ITEMS.find((i) => i.id === data.item_id)?.label, ...data }));
  updateMutateAsync.mockImplementation(async ({ data }) => ({ id: 30, label: 'Droits de douane', ...data }));
});

describe('BillingLineDialog — prestation', () => {
  it('offers the active services of the catalogue only, and takes the catalogue price', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('combobox', { name: /Libellé du catalogue/ }));
    expect(screen.getByRole('option', { name: /Liquidation/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Droits de douane/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: /Liquidation/ }));

    expect(screen.getByLabelText(/Prix unitaire/)).toHaveValue('50000');
    expect(screen.getByText(/Nature : Prestation · compte 706/)).toBeInTheDocument();
  });

  it('shows the line amount as quantity × unit price, then adds the line', async () => {
    const { onClose } = renderDialog();
    await chooseItem('Liquidation');
    await userEvent.clear(screen.getByLabelText(/Quantité/));
    await userEvent.type(screen.getByLabelText(/Quantité/), '3');

    expect(plain(screen.getByText(/150.000 FCFA/).textContent)).toBe('150 000 FCFA');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter la ligne' }));

    expect(addMutateAsync).toHaveBeenCalledWith({ fileId: 4, data: { item_id: 1, quantity: 3, unit_price: 50000 } });
    expect(showToast).toHaveBeenCalledWith('Ligne « Liquidation » ajoutée.');
    expect(onClose).toHaveBeenCalled();
  });

  it('requires a label, in French, before anything is sent', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter la ligne' }));

    expect(screen.getByText('Choisissez un libellé du catalogue.')).toBeInTheDocument();
    expect(addMutateAsync).not.toHaveBeenCalled();
  });
});

describe('BillingLineDialog — débours et caution', () => {
  it('offers the disbursements and deposits, and only the receipt types of the chosen label', async () => {
    renderDialog({ group: 'outlay' });
    await chooseItem('Droits de douane');

    const types = within(screen.getByLabelText('Type de pièce')).getAllByRole('option').map((option) => option.textContent);
    expect(types).toEqual(['Pas encore de pièce', 'Quittance du Trésor']);
    expect(screen.queryByLabelText(/Caution récupérée le/)).not.toBeInTheDocument();
  });

  it('requires the third party, and keeps the type and the reference of the receipt together', async () => {
    renderDialog({ group: 'outlay' });
    await chooseItem('Droits de douane');
    await userEvent.type(screen.getByLabelText(/Montant réel/), '9880593');
    await userEvent.selectOptions(screen.getByLabelText('Type de pièce'), 'quittance_tresor');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter la ligne' }));

    expect(screen.getAllByText('Choisissez le tiers payé.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Le type et la référence de la pièce vont ensemble.').length).toBeGreaterThan(0);
    expect(addMutateAsync).not.toHaveBeenCalled();
  });

  it('adds a justified disbursement with its third party, receipt and payment mode (information only)', async () => {
    renderDialog({ group: 'outlay' });
    await chooseItem('Droits de douane');
    await userEvent.click(screen.getByRole('combobox', { name: /Tiers payé/ }));
    await userEvent.click(screen.getByRole('option', { name: /Trésor public/ }));
    await userEvent.type(screen.getByLabelText(/Montant réel/), '9 880 593');
    await userEvent.selectOptions(screen.getByLabelText('Type de pièce'), 'quittance_tresor');
    await userEvent.type(screen.getByLabelText('Référence'), ' QT-118 ');
    await userEvent.selectOptions(screen.getByLabelText(/Payé par/), 'banque');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter la ligne' }));

    expect(addMutateAsync).toHaveBeenCalledWith({
      fileId: 4,
      data: { item_id: 2, third_party_id: 7, actual_amount: 9880593, receipt_type: 'quittance_tresor', receipt_ref: 'QT-118', paid_from: 'banque' },
    });
  });

  it('places a refusal of the server under the field it concerns', async () => {
    addMutateAsync.mockRejectedValue(new Error('Pièce non acceptée pour « Droits de douane » : quittance du Trésor attendue.'));
    renderDialog({ group: 'outlay' });
    await chooseItem('Droits de douane');
    await userEvent.click(screen.getByRole('combobox', { name: /Tiers payé/ }));
    await userEvent.click(screen.getByRole('option', { name: /Trésor public/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter la ligne' }));

    expect(await screen.findByText(/Pièce non acceptée/)).toBeInTheDocument();
    expect(screen.getByLabelText('Type de pièce')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('BillingLineDialog — modification', () => {
  const LINE = {
    id: 30,
    item_id: 2,
    label: 'Droits de douane',
    nature: 'debours',
    account_number: '4711',
    allowed_receipt_types: ['quittance_tresor'],
    third_party_id: 7,
    third_party_name: 'Trésor public',
    quantity: 1,
    unit_price: null,
    estimated_amount: 9000000,
    actual_amount: null,
    receipt_type: null,
    receipt_ref: null,
    receipt_date: null,
    paid_from: null,
    recovered_at: null,
  };

  it('never changes the label, and sends only what changed', async () => {
    const { onClose } = renderDialog({ group: 'outlay', line: LINE });

    expect(screen.queryByRole('combobox', { name: /Libellé du catalogue/ })).not.toBeInTheDocument();
    expect(screen.getByText('Droits de douane')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Montant réel/), '9880593');
    await userEvent.selectOptions(screen.getByLabelText('Type de pièce'), 'quittance_tresor');
    await userEvent.type(screen.getByLabelText('Référence'), 'QT-118');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(updateMutateAsync).toHaveBeenCalledWith({
      fileId: 4,
      lineId: 30,
      data: { actual_amount: 9880593, receipt_type: 'quittance_tresor', receipt_ref: 'QT-118' },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('closes without a request when nothing changed', async () => {
    const { onClose } = renderDialog({ group: 'outlay', line: LINE });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(updateMutateAsync).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
