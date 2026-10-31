import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import ReceiptsSection from '../billing/ReceiptsSection';

const { showToast, createAsync, reverseMutate, permissions } = vi.hoisted(() => ({
  showToast: vi.fn(),
  createAsync: vi.fn(),
  reverseMutate: vi.fn(),
  permissions: new Set(),
}));

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ can: (permission) => permissions.has(permission) }) }));
vi.mock('../../hooks/useBilling', () => ({
  useCreateReceipt: () => ({ mutateAsync: createAsync, isPending: false }),
  useReverseReceipt: () => ({ mutate: reverseMutate, isPending: false }),
}));

const plain = (text) => text.replace(/\s/g, ' ');
const hasText = (expected) => (_, node) => Boolean(node?.textContent) && plain(node.textContent) === expected && node.children.length === 0;

const RECEIPTS = [
  { id: 3, kind: 'reglement', amount: 200000, received_on: '2026-11-12', method: 'virement', reference: 'VIR-77', note: null, created_by_name: 'Awa Manager', reversed_at: null },
  {
    id: 2,
    kind: 'provision',
    amount: 500000,
    received_on: '2026-11-05',
    method: 'especes',
    reference: null,
    note: 'Remis en main propre',
    created_by_name: 'Awa Manager',
    reversed_at: '2026-11-06T09:00:00Z',
    reversed_by_name: 'Admin SOBRO',
    reverse_reason: 'Saisie en double',
  },
];
const FILE = {
  id: 4,
  number: 'DEB2600004',
  status: 'facture',
  client: { id: 7, name: 'KREW' },
  receipts: RECEIPTS,
  payment: { status: 'partiel', invoiced: 1000000, paid: 200000, balance: 800000, to_refund: 0, provisions: 0, settlements: 200000, refunds: 0 },
};

const renderSection = (file = FILE) => render(<ReceiptsSection file={file} />);

beforeEach(() => {
  vi.clearAllMocks();
  permissions.clear();
});

describe('ReceiptsSection — situation de paiement', () => {
  it('shows the invoiced, received and left-to-pay figures with the payment status, in words', () => {
    renderSection();
    const section = screen.getByRole('region', { name: /Encaissements/ });

    expect(within(section).getByText('Partiellement réglé')).toBeInTheDocument();
    expect(within(section).getByText(hasText('1 000 000 FCFA'))).toBeInTheDocument();
    expect(within(section).getByText('Reste à régler')).toBeInTheDocument();
    expect(within(section).getByText(hasText('800 000 FCFA'))).toBeInTheDocument();
  });

  it('asks the client to be refunded in red when too much was received', () => {
    renderSection({ ...FILE, payment: { ...FILE.payment, status: 'a_rembourser', paid: 1200000, balance: -200000, to_refund: 200000 } });

    expect(screen.getByText('À rembourser au client')).toBeInTheDocument();
    expect(screen.getByText(hasText('200 000 FCFA'))).toBeInTheDocument();
  });

  it('says an open file is not invoiced yet and shows its provisions', () => {
    renderSection({ ...FILE, status: 'ouvert', receipts: [], payment: { status: null, invoiced: 0, paid: 250000, balance: -250000, to_refund: 250000 } });

    expect(screen.getByText(/Ce dossier n’est pas encore facturé\. Provisions reçues : 250.000.FCFA/)).toBeInTheDocument();
    expect(screen.getByText('Aucun encaissement pour ce dossier.')).toBeInTheDocument();
  });

  it('lists the receipts with their sign, and keeps a reversed one visible with its reason', () => {
    renderSection();

    expect(screen.getByText('Règlement')).toBeInTheDocument();
    expect(screen.getByText(hasText('+200 000 FCFA'))).toBeInTheDocument();
    expect(screen.getByText('Annulé')).toBeInTheDocument();
    expect(screen.getByText(/Saisie en double/)).toBeInTheDocument();
    expect(screen.getByText('Remis en main propre')).toBeInTheDocument();
  });

  it('hides the dialog button and the reversal from those without the right', () => {
    renderSection();

    expect(screen.queryByRole('button', { name: 'Enregistrer un encaissement' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Annuler le/ })).not.toBeInTheDocument();
  });

  it('shows nothing for a cancelled file without receipts, and no button without a possible kind', () => {
    permissions.add('receipts:create');
    const { container, rerender } = renderSection({ ...FILE, status: 'annule', receipts: [], payment: { status: null, invoiced: 0, paid: 0, balance: 0, to_refund: 0 } });
    expect(container).toBeEmptyDOMElement();

    rerender(<ReceiptsSection file={{ ...FILE, status: 'annule', payment: { status: null, invoiced: 0, paid: 0, balance: 0, to_refund: 0 } }} />);
    expect(screen.queryByRole('button', { name: 'Enregistrer un encaissement' })).not.toBeInTheDocument();
  });
});

describe('ReceiptsSection — saisie', () => {
  beforeEach(() => {
    permissions.add('receipts:create');
    createAsync.mockResolvedValue({ receipt: { id: 9, kind: 'reglement', amount: 800000 }, payment: {} });
  });

  it('opens on a settlement prefilled with the balance, and sends the receipt', async () => {
    renderSection();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer un encaissement' }));
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByLabelText(/^Type/)).toHaveValue('reglement');
    expect(within(dialog).getByLabelText(/^Montant/)).toHaveValue('800000');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Mode de paiement/), 'virement');
    await userEvent.type(within(dialog).getByLabelText(/^Référence/), 'VIR-88');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(createAsync).toHaveBeenCalledWith({
      fileId: 4,
      data: { kind: 'reglement', amount: 800000, received_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), method: 'virement', reference: 'VIR-88' },
    });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/^Règlement de 800.000.FCFA enregistré\.$/));
  });

  it('asks a reference for anything but cash', async () => {
    renderSection();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer un encaissement' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Mode de paiement/), 'cheque');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findAllByText('La référence est requise hors espèces.')).not.toHaveLength(0);
    expect(createAsync).not.toHaveBeenCalled();

    await userEvent.selectOptions(within(dialog).getByLabelText(/^Mode de paiement/), 'especes');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(createAsync).toHaveBeenCalledWith({ fileId: 4, data: expect.not.objectContaining({ reference: expect.anything() }) });
  });

  it('offers a refund only when there is an excess, and caps it', async () => {
    renderSection({ ...FILE, payment: { ...FILE.payment, status: 'a_rembourser', paid: 1200000, balance: -200000, to_refund: 200000 } });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer un encaissement' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('option', { name: 'Remboursement' })).toBeInTheDocument();

    await userEvent.selectOptions(within(dialog).getByLabelText(/^Type/), 'remboursement');
    await userEvent.clear(within(dialog).getByLabelText(/^Montant/));
    await userEvent.type(within(dialog).getByLabelText(/^Montant/), '200001');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Mode de paiement/), 'especes');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findAllByText(/Le remboursement ne peut dépasser 200.000.FCFA\./)).not.toHaveLength(0);
    expect(createAsync).not.toHaveBeenCalled();
  });

  it('puts a server refusal under the amount, not in a banner', async () => {
    createAsync.mockRejectedValue(new Error('Remboursement trop élevé : le client n’a que 1 FCFA à recevoir.'));
    renderSection();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer un encaissement' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Mode de paiement/), 'especes');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    expect(await within(dialog).findByText(/Remboursement trop élevé/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Montant/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('only offers a provision on an open file', async () => {
    renderSection({ ...FILE, status: 'ouvert', receipts: [], payment: { status: null, invoiced: 0, paid: 0, balance: 0, to_refund: 0 } });
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer un encaissement' }));
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getAllByRole('option', { name: /Provision|Règlement|Remboursement/ })).toHaveLength(1);
    expect(within(dialog).getByLabelText(/^Type/)).toHaveValue('provision');
  });
});

describe('ReceiptsSection — annulation', () => {
  it('reverses a receipt with a reason (admin only), and the reversed one has no button', async () => {
    permissions.add('receipts:reverse');
    reverseMutate.mockImplementation((variables, { onSuccess }) => onSuccess());
    renderSection();

    expect(screen.getAllByRole('button', { name: /^Annuler le/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /^Annuler le règlement de 200.000.FCFA du 12\/11\/2026$/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Virement refusé par la banque');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(reverseMutate).toHaveBeenCalledWith({ id: 3, reason: 'Virement refusé par la banque' }, expect.any(Object));
    expect(showToast).toHaveBeenCalledWith('Encaissement annulé.');
  });
});
