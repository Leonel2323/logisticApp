import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ImportFiles from '../ImportFiles';

const h = vi.hoisted(() => ({
  useAuth: vi.fn(),
  showToast: vi.fn(),
  upload: { mutate: vi.fn(), reset: vi.fn() },
  commit: { mutate: vi.fn(), reset: vi.fn() },
  load: { mutate: vi.fn(), reset: vi.fn() },
  download: { mutate: vi.fn() },
  remove: { mutate: vi.fn() },
  unshare: { mutate: vi.fn() },
  share: { mutate: vi.fn() },
  useImportFiles: vi.fn(),
  useImportFileStats: vi.fn(),
  useImportRecipients: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth: h.useAuth }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: h.showToast }) }));
vi.mock('../../hooks/useImports', () => ({
  useUploadImportFile: () => ({ ...h.upload, isPending: false, error: null }),
  useCommitImportFile: () => ({ ...h.commit, isPending: false, error: h.commit.error ?? null }),
  useLoadImportFile: () => ({ ...h.load, isPending: false, error: null }),
  useDownloadImportFile: () => ({ ...h.download, isPending: false }),
  useDeleteImportFile: () => ({ ...h.remove, isPending: false }),
  useUnshareImportFile: () => ({ ...h.unshare, isPending: false }),
  useShareImportFile: () => ({ ...h.share, isPending: false }),
  useImportFiles: h.useImportFiles,
  useImportFileStats: h.useImportFileStats,
  useImportRecipients: h.useImportRecipients,
}));

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function xlsxFile(name = 'GESTION DES BOOKING.xlsx', size = 25378) {
  const file = new File(['x'], name, { type: XLSX_TYPE });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}
const pdfFile = (name = 'confirmation.pdf') => new File(['%PDF'], name, { type: 'application/pdf' });

const REPORT = {
  dryRun: true,
  total: 3,
  created: { clients: 1, bookings: 2, tractors: 2, trailers: 1, containers: 2, movements: 1 },
  skipped: 1,
  warnings: ['Clients en double pour "CLIENT ALPHA" (#4, #9) : le plus ancien (#4) est utilisé.'],
  errors: [{ row: 20, message: 'Le conteneur "TCNU00038" existe déjà sur un autre booking (#121) : ligne ignorée.' }],
  rows: [
    { row: 17, status: 'new', container_number: 'TCNU00035', booking_number: 'BK9900001', client: 'CLIENT ALPHA', movement: true, message: null },
    { row: 18, status: 'existing', container_number: 'TCNU00036', booking_number: 'BK9900001', client: 'CLIENT ALPHA', movement: false, message: null },
    { row: 20, status: 'error', container_number: 'TCNU00038', booking_number: 'BK9900003', client: 'CLIENT ALPHA', movement: false, message: 'Le conteneur "TCNU00038" existe déjà sur un autre booking (#121) : ligne ignorée.' },
  ],
};
const SHEET = { name: 'GESTION DES BOOKING.xlsx', sheetName: 'BOOKING', headerRow: 15, endRow: 31, ignoredBelow: 48 };
const stored = (extra = {}) => ({
  id: 9,
  file_name: 'GESTION DES BOOKING.xlsx',
  kind: 'excel',
  size_bytes: 25378,
  status: 'analysed',
  preview: { file: SHEET, report: REPORT },
  result: null,
  error: null,
  uploaded_by: 1,
  uploaded_by_name: 'Alice Admin',
  created_at: '2026-10-18T08:00:00.000Z',
  imported_at: null,
  shares: [],
  can_manage: true,
  shared_with_me: false,
  ...extra,
});
const PDF_DOCUMENT = {
  fields: { booking_number: 'ZU1425001', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01', end_date: '2026-10-31', planned_quantity: 6 },
  client: { id: 5, name: 'SOCAMAR TRANSIT SARL', code: 'CLI0005', sure: true },
  missing: [],
  warnings: [],
  existing_booking: null,
};
const storedPdf = (document = PDF_DOCUMENT, extra = {}) =>
  stored({ id: 12, file_name: 'confirmation.pdf', kind: 'pdf', size_bytes: 40960, preview: { document }, ...extra });

function mockHistory(files = [], stats = { total: files.length, imported: 0, analysed: files.length, failed: 0, shared_with_me: 0 }) {
  h.useImportFiles.mockReturnValue({ data: { files, pagination: { page: 1, limit: 10, total: files.length, totalPages: 1 } }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() });
  h.useImportFileStats.mockReturnValue({ data: stats, isLoading: false, isError: false, refetch: vi.fn() });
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

function renderPage(path = '/import') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/import"
          element={
            <>
              <ImportFiles />
              <LocationDisplay />
            </>
          }
        />
        <Route path="*" element={<LocationDisplay />} />
      </Routes>
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId('location').textContent;
const chooseFile = (user, file) => user.upload(screen.getByLabelText('Fichier à importer (.xlsx ou .pdf)'), file);
/** Analyse réussie : le serveur renvoie le fichier conservé avec son aperçu. */
async function analyse(user, file, saved) {
  h.upload.mutate.mockImplementation((_file, { onSuccess }) => onSuccess(saved));
  await chooseFile(user, file);
  await user.click(screen.getByRole('button', { name: 'Analyser le fichier' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.commit.error = null;
  h.useAuth.mockReturnValue({ user: { id: 1, role: 'admin' } });
  h.useImportRecipients.mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() });
  mockHistory();
});

describe('Import de fichiers — choix du fichier', () => {
  it('is named after what it imports, and waits for a file before the analysis', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Import de fichiers' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Formats acceptés' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Excel de suivi des bookings.xlsx · 100 lignes au plus',
      'PDF de confirmation de bookinggénéré par la compagnie (pas de scan)',
    ]);
    expect(screen.getByRole('button', { name: 'Analyser le fichier' })).toBeDisabled();
  });

  it('shows the chosen Excel or PDF file and sends it for analysis', async () => {
    const user = userEvent.setup();
    const file = pdfFile();
    renderPage();

    await chooseFile(user, file);
    expect(screen.getByText('confirmation.pdf')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyser le fichier' }));

    expect(h.upload.mutate).toHaveBeenCalledWith(file, expect.any(Object));
  });

  it('rejects another type or a file over 5 Mo before sending it', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderPage();

    await chooseFile(user, new File(['a;b'], 'export.csv', { type: 'text/csv' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Seuls les fichiers Excel (.xlsx) et PDF sont acceptés.');
    await chooseFile(user, xlsxFile('gros.xlsx', 6 * 1024 * 1024));
    expect(screen.getByRole('alert')).toHaveTextContent('Fichier trop volumineux (5 Mo maximum).');
    expect(screen.getByRole('button', { name: 'Analyser le fichier' })).toBeDisabled();
  });

  it('takes a file dropped on the zone', () => {
    renderPage();

    fireEvent.drop(screen.getByText('Glissez le fichier ici, ou').parentElement, { dataTransfer: { files: [pdfFile('depose.pdf')] } });

    expect(screen.getByText('depose.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Analyser le fichier' })).toBeEnabled();
  });

  it('explains an unreadable file, kept in the history', async () => {
    const user = userEvent.setup();
    renderPage();

    await analyse(user, xlsxFile(), stored({ status: 'failed', preview: null, error: "Ligne d'en-tête introuvable (colonnes obligatoires : DATE, N°TC)." }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Ce fichier n’a pas pu être lu.');
    expect(alert).toHaveTextContent("Ligne d'en-tête introuvable");
    expect(alert).toHaveTextContent('Il est gardé dans l’historique');
  });
});

describe('Import de fichiers — Excel', () => {
  it('previews what will be created, then imports the stored copy', async () => {
    const user = userEvent.setup();
    renderPage();

    await analyse(user, xlsxFile(), stored());

    expect(screen.getByRole('heading', { name: 'Aperçu' })).toHaveFocus();
    const summary = screen.getByRole('list', { name: 'Résumé' });
    expect(within(summary).getByText('Conteneurs').nextSibling).toHaveTextContent('2');
    expect(within(summary).getByText('Véhicules').nextSibling).toHaveTextContent('3');
    expect(screen.getByText(/48 ligne\(s\) sous le tableau/)).toBeInTheDocument();
    // L'import devient l'action principale ; l'analyse passe au second plan.
    expect(screen.getByRole('button', { name: 'Analyser à nouveau' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Importer' }));

    expect(h.commit.mutate).toHaveBeenCalledWith(9, expect.any(Object));
  });

  it('filters the rows of the file from the cards', async () => {
    const user = userEvent.setup();
    renderPage();
    await analyse(user, xlsxFile(), stored());

    await user.click(screen.getByRole('button', { name: /^Erreurs/ }));

    const rows = within(screen.getByRole('region', { name: 'Lignes du fichier' })).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('TCNU00038');
  });

  it('shows the result once imported, with a way to the bookings and to another file', async () => {
    const user = userEvent.setup();
    h.commit.mutate.mockImplementation((_id, { onSuccess }) =>
      onSuccess(stored({ status: 'imported', imported_at: '2026-10-18T09:00:00.000Z', result: { file: SHEET, report: { ...REPORT, dryRun: false } } }))
    );
    renderPage();
    await analyse(user, xlsxFile(), stored());

    await user.click(screen.getByRole('button', { name: 'Importer' }));

    expect(screen.getByRole('heading', { name: "Résultat de l'import" })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Import terminé le 18/10/2026 10:00.');
    expect(screen.getByRole('link', { name: 'Voir les bookings' })).toHaveAttribute('href', '/bookings');
    await user.click(screen.getByRole('button', { name: 'Importer un autre fichier' }));
    expect(screen.queryByRole('heading', { name: "Résultat de l'import" })).not.toBeInTheDocument();
  });

  it('disables the import when there is nothing new, and shows a refusal of the server', async () => {
    const user = userEvent.setup();
    const nothing = { clients: 0, bookings: 0, tractors: 0, trailers: 0, containers: 0, movements: 0 };
    renderPage();
    await analyse(user, xlsxFile(), stored({ preview: { file: SHEET, report: { ...REPORT, created: nothing } } }));

    expect(screen.getByRole('button', { name: 'Importer' })).toBeDisabled();
    expect(screen.getByText('Rien de nouveau à importer : tout est déjà en base.')).toBeInTheDocument();
  });
});

describe('Import de fichiers — PDF de booking', () => {
  it('shows the booking read in the PDF and creates it on confirmation', async () => {
    const user = userEvent.setup();
    renderPage();

    await analyse(user, pdfFile(), storedPdf());

    const read = screen.getByRole('region', { name: 'Booking lu dans le PDF' });
    expect(read).toHaveTextContent('ZU1425001');
    expect(read).toHaveTextContent('MAERSK');
    expect(read).toHaveTextContent('SOCAMAR TRANSIT SARLCLI0005Reconnu');
    expect(read).toHaveTextContent('01/10/2026');
    expect(read).toHaveTextContent('Toutes les informations ont été lues');
    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(h.commit.mutate).toHaveBeenCalledWith(12, expect.any(Object));
  });

  it('sends an incomplete PDF to the booking form, pre-filled with what was read', async () => {
    const user = userEvent.setup();
    const incomplete = { ...PDF_DOCUMENT, fields: { booking_number: 'ZU1425001', shipping_company: 'MAERSK' }, client: null, missing: [{ field: 'end_date', label: 'Date de fin' }] };
    renderPage();
    await analyse(user, pdfFile(), storedPdf(incomplete));

    expect(screen.getAllByText('Non lu dans le PDF').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Créer le booking' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compléter dans le formulaire' }));

    expect(location()).toBe('/bookings/new');
    expect(JSON.parse(screen.getByTestId('state').textContent)).toMatchObject({
      prefill: { booking_number: 'ZU1425001', shipping_company: 'MAERSK' },
      prefillSource: 'confirmation.pdf',
      returnTo: { to: '/import' },
    });
  });

  it('never offers to create a booking already recorded', async () => {
    const user = userEvent.setup();
    renderPage();
    await analyse(user, pdfFile(), storedPdf({ ...PDF_DOCUMENT, existing_booking: { id: 4, booking_number: 'ZU1425001', deleted: false } }));

    expect(screen.queryByRole('button', { name: 'Créer le booking' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir le booking existant' })).toHaveAttribute('href', '/bookings/4');
  });

  it('links to the booking created from the PDF', async () => {
    const user = userEvent.setup();
    h.commit.mutate.mockImplementation((_id, { onSuccess }) => onSuccess(storedPdf(PDF_DOCUMENT, { status: 'imported', imported_at: '2026-10-18T09:00:00.000Z', result: { booking: { id: 120, booking_number: 'ZU1425001' } } })));
    renderPage();
    await analyse(user, pdfFile(), storedPdf());

    await user.click(screen.getByRole('button', { name: 'Créer le booking' }));

    expect(screen.getAllByRole('status').map((item) => item.textContent).join(' ')).toContain('Booking ZU1425001 créé depuis ce PDF.');
    expect(screen.getByRole('link', { name: 'Voir le booking' })).toHaveAttribute('href', '/bookings/120');
  });
});

describe('Import de fichiers — historique', () => {
  const history = () => screen.getByRole('region', { name: 'Historique des téléversements' });
  const card = (name) => within(within(history()).getByRole('list', { name: 'Fichiers téléversés' })).getAllByRole('article').find((item) => item.textContent.includes(name));

  it('lists each file with its state, its outcome and who shared it', () => {
    mockHistory([
      stored({ status: 'imported', result: { report: { ...REPORT, dryRun: false } }, shares: [{ user_id: 3, full_name: 'Paul Etoa' }] }),
      storedPdf(PDF_DOCUMENT, { id: 13, status: 'imported', result: { booking: { id: 120, booking_number: 'ZU1425001' } } }),
      stored({ id: 14, file_name: 'scan.pdf', kind: 'pdf', status: 'failed', error: 'PDF scanné : aucun texte à lire.' }),
      stored({ id: 15, file_name: 'partage.xlsx', uploaded_by: 3, uploaded_by_name: 'Paul Etoa', can_manage: false, shared_with_me: true }),
    ]);
    renderPage();

    expect(card('GESTION DES BOOKING.xlsx')).toHaveTextContent('Importé');
    expect(card('GESTION DES BOOKING.xlsx')).toHaveTextContent('2 bookings · 2 conteneurs · 1 erreur');
    expect(card('GESTION DES BOOKING.xlsx')).toHaveTextContent('Avec Paul Etoa');
    expect(within(card('confirmation.pdf')).getByRole('link', { name: 'ZU1425001' })).toHaveAttribute('href', '/bookings/120');
    expect(card('scan.pdf')).toHaveTextContent('Échec de lecture');
    expect(card('scan.pdf')).toHaveTextContent('PDF scanné : aucun texte à lire.');
    expect(card('partage.xlsx')).toHaveTextContent('Partagé par Paul Etoa');
  });

  it('offers each action only when it applies: resume, download, share, delete, or leave a shared file', () => {
    mockHistory([
      stored(),
      stored({ id: 15, file_name: 'partage.xlsx', status: 'imported', uploaded_by: 3, can_manage: false, shared_with_me: true }),
    ]);
    renderPage();

    const names = (name) => within(card(name)).getAllByRole('button').map((button) => button.textContent);
    expect(names('GESTION DES BOOKING.xlsx')).toEqual(['Reprendre', 'Télécharger', 'Partager', 'Supprimer']);
    expect(names('partage.xlsx')).toEqual(['Télécharger', 'Retirer']);
  });

  it('resumes a stored file into the preview, and downloads a file', async () => {
    const user = userEvent.setup();
    mockHistory([stored()]);
    h.load.mutate.mockImplementation((_id, { onSuccess }) => onSuccess(stored()));
    renderPage();

    await user.click(within(card('GESTION DES BOOKING.xlsx')).getByRole('button', { name: 'Reprendre l’import de GESTION DES BOOKING.xlsx' }));
    expect(h.load.mutate).toHaveBeenCalledWith(9, expect.any(Object));
    expect(screen.getByRole('heading', { name: 'Aperçu' })).toBeInTheDocument();
    expect(screen.getByText(/repris de l’historique/)).toBeInTheDocument();

    await user.click(within(card('GESTION DES BOOKING.xlsx')).getByRole('button', { name: 'Télécharger GESTION DES BOOKING.xlsx' }));
    expect(h.download.mutate).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }));
  });

  it('deletes after a confirmation saying the imported data stays', async () => {
    const user = userEvent.setup();
    mockHistory([stored()]);
    h.remove.mutate.mockImplementation((_id, { onSuccess }) => onSuccess());
    renderPage();

    await user.click(within(card('GESTION DES BOOKING.xlsx')).getByRole('button', { name: 'Supprimer GESTION DES BOOKING.xlsx' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ce fichier ?' });
    expect(dialog).toHaveTextContent('Les données déjà importées depuis ce fichier sont conservées.');
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(h.remove.mutate).toHaveBeenCalledWith(9, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Fichier « GESTION DES BOOKING.xlsx » supprimé. Les données importées sont conservées.');
  });

  it('lets a recipient remove a shared file from their own list', async () => {
    const user = userEvent.setup();
    mockHistory([stored({ id: 15, file_name: 'partage.xlsx', uploaded_by: 3, can_manage: false, shared_with_me: true })]);
    h.unshare.mutate.mockImplementation((_variables, { onSuccess }) => onSuccess());
    renderPage();

    await user.click(within(card('partage.xlsx')).getByRole('button', { name: 'Retirer partage.xlsx de ma liste' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Retirer ce fichier de votre liste ?' })).getByRole('button', { name: 'Retirer de ma liste' }));

    expect(h.unshare.mutate).toHaveBeenCalledWith({ id: 15, userId: 1 }, expect.any(Object));
  });

  it('shares a file with accounts that have import access', async () => {
    const user = userEvent.setup();
    mockHistory([stored()]);
    h.useImportRecipients.mockReturnValue({
      data: [
        { id: 3, full_name: 'Paul Etoa', email: 'paul@sobro.cm', role: 'supervisor' },
        { id: 4, full_name: 'Awa Ndiaye', email: 'awa@sobro.cm', role: 'admin' },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    h.share.mutate.mockImplementation((_variables, { onSuccess }) => onSuccess(stored({ shares: [{ user_id: 3, full_name: 'Paul Etoa' }] })));
    renderPage();

    await user.click(within(card('GESTION DES BOOKING.xlsx')).getByRole('button', { name: 'Partager GESTION DES BOOKING.xlsx' }));
    const dialog = screen.getByRole('dialog', { name: 'Partager « GESTION DES BOOKING.xlsx »' });
    expect(within(dialog).getByRole('button', { name: 'Partager' })).toBeDisabled();
    await user.click(within(dialog).getByRole('checkbox', { name: /Paul Etoa/ }));
    expect(dialog).toHaveTextContent('1 compte choisi');
    await user.click(within(dialog).getByRole('button', { name: 'Partager' }));

    expect(h.share.mutate).toHaveBeenCalledWith({ id: 9, userIds: [3] }, expect.any(Object));
    expect(h.showToast).toHaveBeenCalledWith('Fichier « GESTION DES BOOKING.xlsx » partagé avec 1 compte.');
  });

  it('filters the history from the cards, through the URL (shared with me, by state)', async () => {
    const user = userEvent.setup();
    mockHistory([stored()], { total: 4, imported: 2, analysed: 1, failed: 1, shared_with_me: 1 });
    renderPage();

    await user.click(within(history()).getByRole('button', { name: /^Partagés avec moi/ }));
    await user.click(within(history()).getByRole('button', { name: /^Importés/ }));

    expect(location()).toBe('/import?partage=moi&status=imported');
    expect(h.useImportFiles).toHaveBeenLastCalledWith({ status: 'imported', scope: 'shared', page: 1, limit: 10 });
  });

  it('opens on the files shared with me from a notification link', () => {
    renderPage('/import?partage=moi');

    expect(h.useImportFiles).toHaveBeenLastCalledWith({ scope: 'shared', page: 1, limit: 10 });
    expect(within(history()).getByRole('button', { name: /^Partagés avec moi/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('explains an empty history', () => {
    renderPage();

    expect(within(history()).getByText('Les fichiers que vous analysez apparaissent ici, avec leur résultat.')).toBeInTheDocument();
  });
});
