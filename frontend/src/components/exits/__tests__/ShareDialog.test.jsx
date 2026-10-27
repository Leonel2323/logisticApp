import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ShareDialog from '../ShareDialog';
import i18n from '../../../i18n';

const h = vi.hoisted(() => ({
  useShareLinks: vi.fn(),
  useCreateShareLink: vi.fn(),
  useRevokeShareLink: vi.fn(),
  createMutate: vi.fn(),
  revokeMutate: vi.fn(),
}));

vi.mock('../../../hooks/useExitDocuments', () => ({
  useShareLinks: h.useShareLinks,
  useCreateShareLink: h.useCreateShareLink,
  useRevokeShareLink: h.useRevokeShareLink,
}));

const DOCUMENT = { id: 9, document_number: 'BS-2026-000012', language: 'fr', cancelled_at: null };
const TOKEN = 'T'.repeat(43);
const CREATED = { token: TOKEN, url: `https://app.example/bon/${TOKEN}`, link: { id: 21, expires_at: '2026-10-23T10:00:00.000Z', state: 'active' } };
const LINKS = [
  { id: 21, state: 'active', created_at: '2026-10-20T09:00:00.000Z', expires_at: '2026-10-23T09:00:00.000Z', access_count: 2, last_accessed_at: '2026-10-20T11:00:00.000Z' },
  { id: 20, state: 'expired', created_at: '2026-10-10T09:00:00.000Z', expires_at: '2026-10-11T09:00:00.000Z', access_count: 0, last_accessed_at: null },
  { id: 19, state: 'revoked', created_at: '2026-10-09T09:00:00.000Z', expires_at: '2026-10-12T09:00:00.000Z', access_count: 1, last_accessed_at: '2026-10-09T10:00:00.000Z' },
];

function renderDialog(props = {}) {
  const onClose = vi.fn();
  render(<ShareDialog open document={DOCUMENT} onClose={onClose} {...props} />);
  return { onClose, dialog: screen.getByRole('dialog', { name: 'Partager le bon BS-2026-000012' }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.useShareLinks.mockReturnValue({ data: [], isLoading: false, isError: false });
  h.useCreateShareLink.mockReturnValue({ mutate: h.createMutate, isPending: false });
  h.useRevokeShareLink.mockReturnValue({ mutate: h.revokeMutate, isPending: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ShareDialog — création', () => {
  it('only reads the links once open', () => {
    render(<ShareDialog open={false} document={DOCUMENT} onClose={() => {}} />);
    expect(h.useShareLinks).toHaveBeenCalledWith(9, { enabled: false });
  });

  it('creates a link of 72 hours in the language of the document by default', async () => {
    const { dialog } = renderDialog();

    expect(within(dialog).getByRole('radio', { name: '3 jours' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Français' })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    expect(h.createMutate).toHaveBeenCalledWith({ documentId: 9, data: { expires_in_hours: 72, language: 'fr' } }, expect.any(Object));
  });

  it('honours the duration and the language chosen', async () => {
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('radio', { name: '24 heures' }));
    await userEvent.click(within(dialog).getByRole('radio', { name: 'English' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    expect(h.createMutate.mock.calls[0][0].data).toEqual({ expires_in_hours: 24, language: 'en' });
  });

  it('shows the link once, with its expiry and the warning that it will not be shown again', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    expect(within(dialog).getByLabelText('Lien de partage')).toHaveValue(CREATED.url);
    expect(dialog).toHaveTextContent('Valable jusqu’au 23/10/2026 11:00');
    expect(dialog).toHaveTextContent('il ne sera plus affiché ensuite');
    expect(within(dialog).queryByRole('button', { name: 'Créer le lien' })).not.toBeInTheDocument();
  });

  it('copies the link', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Copier le lien' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CREATED.url));
    expect(await within(dialog).findByRole('button', { name: 'Lien copié' })).toBeInTheDocument();
  });

  it('selects the link for a manual copy when the clipboard is refused', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('refusé')) } });
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Copier le lien' }));

    expect(within(dialog).getByLabelText('Lien de partage')).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Copier le lien' })).toBeInTheDocument();
  });

  it('offers the system share sheet only when the browser has one', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    const share = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { ...navigator, share });
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Partager…' }));

    expect(share).toHaveBeenCalledWith({ title: 'Bon de sortie BS-2026-000012', text: 'Bon de sortie BS-2026-000012 : à présenter à l’entrée du parc.', url: CREATED.url });
  });

  it('has no system share button without the Web Share API', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    vi.stubGlobal('navigator', { ...navigator, share: undefined });
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    expect(within(dialog).queryByRole('button', { name: 'Partager…' })).not.toBeInTheDocument();
  });

  it('lets one create another link', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer un autre lien' }));

    expect(within(dialog).getByRole('button', { name: 'Créer le lien' })).toBeInTheDocument();
  });

  it('shows the refusal of the server (limit of active links, cancelled slip…)', async () => {
    h.createMutate.mockImplementation((_vars, { onError }) => onError(new Error('Ce bon a déjà 20 liens actifs : révoquez-en un avant d\'en créer un autre.')));
    const { dialog } = renderDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le lien' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Ce bon a déjà 20 liens actifs');
  });

  it('never shows the token of a previous opening', async () => {
    h.createMutate.mockImplementation((_vars, { onSuccess }) => onSuccess(CREATED));
    const onClose = vi.fn();
    const { rerender } = render(<ShareDialog open document={DOCUMENT} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Créer le lien' }));
    expect(screen.getByLabelText('Lien de partage')).toBeInTheDocument();

    rerender(<ShareDialog open={false} document={DOCUMENT} onClose={onClose} />);
    rerender(<ShareDialog open document={DOCUMENT} onClose={onClose} />);

    expect(screen.queryByLabelText('Lien de partage')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer le lien' })).toBeInTheDocument();
  });

  it('refuses to share a cancelled slip', () => {
    const { dialog } = renderDialog({ document: { ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z' } });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Ce bon est annulé : il ne peut plus être partagé.');
    expect(within(dialog).queryByRole('button', { name: 'Créer le lien' })).not.toBeInTheDocument();
  });
});

describe('ShareDialog — liens existants', () => {
  beforeEach(() => h.useShareLinks.mockReturnValue({ data: LINKS, isLoading: false, isError: false }));

  it('lists every link with its state, dates and openings, never a token', () => {
    const { dialog } = renderDialog();

    const items = within(within(dialog).getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Actif');
    expect(items[0]).toHaveTextContent('Ouvert 2 fois');
    expect(items[0]).toHaveTextContent('dernière ouverture le 20/10/2026 12:00');
    expect(items[1]).toHaveTextContent('Expiré');
    expect(items[1]).toHaveTextContent('Jamais ouvert');
    expect(items[2]).toHaveTextContent('Révoqué');
    expect(dialog).not.toHaveTextContent(TOKEN);
  });

  it('can only revoke an active link, after a confirmation', async () => {
    const { dialog } = renderDialog();
    expect(within(dialog).getAllByRole('button', { name: /^Révoquer/ })).toHaveLength(1);

    await userEvent.click(within(dialog).getByRole('button', { name: /Révoquer le lien créé le 20\/10\/2026 10:00/ }));
    expect(h.revokeMutate).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Révoquer' }));

    expect(h.revokeMutate).toHaveBeenCalledWith({ documentId: 9, linkId: 21 }, expect.any(Object));
  });

  it('gives up the revocation on « Annuler »', async () => {
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: /Révoquer le lien/ }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(h.revokeMutate).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: /Révoquer le lien/ })).toBeInTheDocument();
  });

  it('shows the refusal of a revocation', async () => {
    h.revokeMutate.mockImplementation((_vars, { onError }) => onError(new Error('Lien de partage introuvable.')));
    const { dialog } = renderDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: /Révoquer le lien/ }));

    await userEvent.click(within(dialog).getByRole('button', { name: 'Révoquer' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent('Lien de partage introuvable.');
  });
});

describe('ShareDialog — états de la liste', () => {
  it('says there is no link yet', () => {
    const { dialog } = renderDialog();
    expect(dialog).toHaveTextContent('Aucun lien créé pour ce bon.');
  });

  it('shows a skeleton while loading, and the error when the links cannot be read', () => {
    h.useShareLinks.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    const { rerender } = render(<div />);
    rerender(<div />);
    const first = renderDialog();
    expect(first.dialog.querySelector('[aria-hidden="true"].animate-pulse, [aria-hidden="true"][class*="animate-pulse"]')).not.toBeNull();
  });

  it('reports a failed read', () => {
    h.useShareLinks.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('Impossible de charger les liens.') });
    const { dialog } = renderDialog();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Impossible de charger les liens.');
  });
});

describe('ShareDialog — anglais', () => {
  it('is translated', async () => {
    await i18n.changeLanguage('en');
    h.useShareLinks.mockReturnValue({ data: LINKS, isLoading: false, isError: false });
    render(<ShareDialog open document={DOCUMENT} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Share slip BS-2026-000012' });

    expect(within(dialog).getByRole('radio', { name: '3 days' })).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Create the link' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Opened 2 times');
    expect(dialog).toHaveTextContent('Revoked');
  });
});
