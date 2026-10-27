const { renderExitDocument, buildSections, formatDateTime, verificationUrl, pdfFileName } = require('../exitDocumentPdfService');
const path = require('path');
const { execFile } = require('child_process');
const { LABELS } = require('../../locales/documents');

const DOCUMENT = {
  id: 1,
  document_number: 'BS-2026-000012',
  verification_code: 'ABCDEFGH2345',
  destination_type: 'client',
  destination_name: 'CAMRAIL Bonabéri',
  destination_address: 'Zone industrielle, Douala',
  reason: 'livraison',
  reason_note: null,
  vessel_name: null,
  voyage_number: null,
  seal_number: 'P123456',
  notes: 'Conteneur fragile - ne pas gerber.',
  processed: false,
  language: 'fr',
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  cancel_reason: null,
  snapshot: {
    container: { number: 'MSCU1234567', type: '40FT', state: 'PLEIN', category: 'reefer', merchandise: 'Cacao en fèves' },
    booking: { id: 10, number: 'BK-2026-001', shipping_company: 'MSC' },
    shipper: { id: 3, code: 'CLI-3', name: 'SOCOPAO', phone: '+237699000111' },
    consignee: { id: 4, code: 'CLI-4', name: 'CAMRAIL', phone: '+237677123456' },
    vehicle: { id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SR1234', type: 'TRACTEUR_SEMI' },
    driver: { id: 12, name: 'Paul Ngono', phone: '+237655000222', permit_number: 'P-77' },
    issuer: { id: 2, name: 'Aline Mbarga' },
    arrived_at: '2026-10-01T08:00:00.000Z',
    exited_at: '2026-10-20T09:30:00.000Z',
  },
};

const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\n/g) ?? []).length;
// pdf.js est un module ES : le texte est lu par un petit processus Node (test/pdfTextCli.js).
const CLI = path.join(__dirname, '../../../test/pdfTextCli.js');
const text = (buffer) =>
  new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [CLI], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr || err.message)) : resolve(JSON.parse(stdout).join('\n'))
    );
    child.stdin.end(buffer);
  });

describe('formatDateTime', () => {
  it('uses the Douala time (UTC+1) and plain spaces', () => {
    expect(formatDateTime('2026-10-20T09:30:00.000Z', 'fr')).toBe('20/10/2026 10:30');
    expect(formatDateTime('2026-10-20T09:30:00.000Z', 'en')).toBe('20 Oct 2026 10:30');
    // Ni espace insécable (U+00A0) ni espace fine insécable (U+202F) : Helvetica ne sait pas les écrire.
    const special = new RegExp(`[${String.fromCharCode(0x202f)}${String.fromCharCode(0xa0)}]`);
    expect(formatDateTime('2026-10-20T09:30:00.000Z', 'fr')).not.toMatch(special);
  });

  it('is empty for a missing or invalid date', () => {
    expect(formatDateTime(null, 'fr')).toBeNull();
    expect(formatDateTime('pas une date', 'fr')).toBeNull();
  });

  it('does not shift the day around midnight in Douala', () => {
    expect(formatDateTime('2026-12-31T23:30:00Z', 'fr')).toBe('01/01/2027 00:30');
  });
});

describe('buildSections', () => {
  it('lists the frozen values with French labels', () => {
    const s = buildSections(DOCUMENT, 'fr');
    expect(s.container).toEqual([
      ['Numéro', 'MSCU1234567'],
      ['Type', '40FT'],
      ['État', 'Plein'],
      ['Catégorie', 'Réfrigéré (reefer)'],
      ['Marchandise', 'Cacao en fèves'],
      ['Plomb', 'P123456'],
    ]);
    expect(s.destination).toContainEqual(['Type', 'Client / chargeur']);
    expect(s.reason).toEqual([['Motif', 'Livraison']]);
    expect(s.transport).toContainEqual(['Véhicule', 'TRSRLT0018 (Tracteur + semi-remorque)']);
    expect(s.exit).toContainEqual(['Traité à la sortie', 'Non, le traitement continue']);
  });

  it('keeps phone numbers whole, E.164, never truncated', () => {
    const s = buildSections(DOCUMENT, 'fr');
    expect(s.transport).toContainEqual(['Téléphone', '+237655000222']);
    expect(s.booking).toContainEqual(['Expéditeur', 'SOCOPAO - +237699000111']);
    expect(s.booking).toContainEqual(['Destinataire', 'CAMRAIL - +237677123456']);
  });

  it('translates the labels and values to English', () => {
    const s = buildSections({ ...DOCUMENT, processed: true }, 'en');
    expect(s.container).toContainEqual(['Status', 'Full']);
    expect(s.destination).toContainEqual(['Type', 'Client / shipper']);
    expect(s.reason).toEqual([['Reason', 'Delivery']]);
    expect(s.exit).toContainEqual(['Processed on exit', 'Yes']);
  });

  it('shows the vessel and voyage for an export only', () => {
    const exp = buildSections({ ...DOCUMENT, reason: 'export', vessel_name: 'MSC Anna', voyage_number: '045E' }, 'fr');
    expect(exp.reason).toEqual([['Motif', 'Export'], ['Navire', 'MSC Anna'], ['Voyage', '045E']]);
    const other = buildSections({ ...DOCUMENT, vessel_name: 'MSC Anna' }, 'fr');
    expect(other.reason.some(([label]) => label === 'Navire')).toBe(false);
  });

  it('drops empty values and tolerates a missing consignee, driver or booking', () => {
    const s = buildSections(
      { ...DOCUMENT, seal_number: null, notes: null, snapshot: { ...DOCUMENT.snapshot, consignee: null, driver: null, booking: null } },
      'fr'
    );
    expect(s.container.some(([label]) => label === 'Plomb')).toBe(false);
    expect(s.booking).toEqual([['Expéditeur', 'SOCOPAO - +237699000111']]);
    expect(s.transport.some(([label]) => label === 'Chauffeur')).toBe(false);
    expect(s.notes).toBeNull();
  });
});

describe('the label catalogues', () => {
  const keysOf = (value, prefix = '') =>
    Object.entries(value).flatMap(([key, nested]) =>
      nested && typeof nested === 'object' ? keysOf(nested, `${prefix}${key}.`) : [`${prefix}${key}`]
    );

  it('have the same keys in French and in English', () => {
    expect(keysOf(LABELS.en).sort()).toEqual(keysOf(LABELS.fr).sort());
  });

  it('only use characters the PDF font can print', () => {
    // WinAnsi : latin de base + supplément latin-1 ; pas de flèche, d'emoji ni d'espace fine.
    const all = JSON.stringify(LABELS);
    const outside = new RegExp(`[^${String.fromCharCode(0x20)}-${String.fromCharCode(0xff)}]`);
    expect(all).not.toMatch(outside);
  });
});

describe('renderExitDocument', () => {
  // Chaque test lit le texte par un processus Node qui charge pdf.js : plus long que les 5 s par défaut.
  jest.setTimeout(60000);

  it('produces a one-page PDF with the number, the container and the destination', async () => {
    const pdf = await renderExitDocument(DOCUMENT, { issuerName: 'Aline Mbarga' });

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);
    const content = await text(pdf);
    expect(content).toContain('BON DE SORTIE');
    expect(content).toContain('BS-2026-000012');
    expect(content).toContain('MSCU1234567');
    expect(content).toContain('CAMRAIL Bonabéri');
    expect(content).toContain('Cacao en fèves');
    expect(content).toContain('Aline Mbarga');
    expect(content).toContain('20/10/2026 10:30');
  });

  it('prints the phones in full and the verification address under the QR', async () => {
    const content = await text(await renderExitDocument(DOCUMENT));

    expect(content).toContain('+237655000222');
    expect(content).toContain('SOCOPAO - +237699000111');
    expect(content).toContain('/verification/BS-2026-000012/ABCDEFGH2345');
    expect(content).toContain('ABCDEFGH2345');
  });

  it('prints the three signature blocks', async () => {
    const content = await text(await renderExitDocument(DOCUMENT));
    ['Responsable du parc', 'Chauffeur', 'Réceptionnaire'].forEach((title) => expect(content).toContain(title));
  });

  it('is written in English on request, whatever the language of the document', async () => {
    const content = await text(await renderExitDocument(DOCUMENT, { language: 'en' }));

    expect(content).toContain('CONTAINER EXIT SLIP');
    expect(content).toContain('Yard manager');
    expect(content).toContain('20 Oct 2026 10:30');
    expect(content).not.toContain('BON DE SORTIE');
  });

  it('follows the language of the document by default, then French', async () => {
    expect(await text(await renderExitDocument({ ...DOCUMENT, language: 'en' }))).toContain('CONTAINER EXIT SLIP');
    expect(await text(await renderExitDocument({ ...DOCUMENT, language: 'xx' }))).toContain('BON DE SORTIE');
    expect(await text(await renderExitDocument(DOCUMENT, { language: 'de' }))).toContain('BON DE SORTIE');
  });

  it('shows the vessel for an export', async () => {
    const content = await text(
      await renderExitDocument({ ...DOCUMENT, reason: 'export', destination_type: 'terminal', vessel_name: 'MSC Anna', voyage_number: '045E' })
    );
    expect(content).toContain('MSC Anna');
    expect(content).toContain('045E');
  });

  it('marks a cancelled document: watermark, notice, date and reason', async () => {
    const pdf = await renderExitDocument({ ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00.000Z', cancel_reason: 'Erreur de saisie' });

    const content = await text(pdf);
    expect(content).toContain('ANNULÉ');
    expect(content).toContain("Ce bon n'est plus valable");
    expect(content).toContain('21/10/2026 09:00');
    expect(content).toContain('Erreur de saisie');
    expect(pageCount(pdf)).toBe(1);
  });

  it('does not show the cancellation marks on a valid document', async () => {
    expect(await text(await renderExitDocument(DOCUMENT))).not.toContain('ANNULÉ');
  });

  it('stays on one page with the longest allowed entries', async () => {
    const long = (n) => 'Mot '.repeat(Math.ceil(n / 4)).slice(0, n).trim();
    const pdf = await renderExitDocument({
      ...DOCUMENT,
      destination_name: long(150),
      destination_address: long(255),
      reason: 'autre',
      reason_note: long(255),
      notes: long(500),
      cancelled_at: '2026-10-21T08:00:00.000Z',
      cancel_reason: long(500),
      snapshot: { ...DOCUMENT.snapshot, container: { ...DOCUMENT.snapshot.container, merchandise: long(255) } },
    });
    expect(pageCount(pdf)).toBe(1);
  });

  it('works for an exit without consignee, driver, booking or vehicle details', async () => {
    const pdf = await renderExitDocument({
      ...DOCUMENT,
      seal_number: null,
      notes: null,
      snapshot: { container: { number: 'MSCU1234567', type: '40FT', state: 'VIDE' }, issuer: { id: 2, name: 'A' } },
    });
    expect(pageCount(pdf)).toBe(1);
    expect(await text(pdf)).toContain('MSCU1234567');
  });

  it('is deterministic enough to be the same document: same text on every download', async () => {
    expect(await text(await renderExitDocument(DOCUMENT))).toBe(await text(await renderExitDocument(DOCUMENT)));
  });
});

describe('verificationUrl / pdfFileName', () => {
  it('points to the public verification page with the number and the code', () => {
    expect(verificationUrl(DOCUMENT)).toMatch(/^https?:\/\/[^/]+\/verification\/BS-2026-000012\/ABCDEFGH2345$/);
  });

  it('names the downloaded file after the document', () => {
    expect(pdfFileName(DOCUMENT)).toBe('bon-de-sortie-BS-2026-000012.pdf');
  });
});
