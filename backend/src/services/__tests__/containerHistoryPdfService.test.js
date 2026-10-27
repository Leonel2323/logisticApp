const path = require('path');
const { execFile } = require('child_process');
const { renderContainerHistory, buildHistoryRows, formatDuration, historyFileName } = require('../containerHistoryPdfService');

jest.setTimeout(60000);

const CONTAINER = {
  id: 5,
  container_number: 'MSCU1234567',
  type: '40HC',
  state: 'PLEIN',
  category: 'reefer',
  merchandise: 'Bananes plantain',
  status: 'en_cours',
  is_processed: false,
  booking: { id: 10, booking_number: 'LT1400002', shipping_company: 'MAERSK' },
  client: { id: 3, name: 'SOCAMAR TRANSIT SARL', phone: '+237699000111' },
  consignee: null,
};
const SLIP = {
  id: 9,
  document_number: 'BS-2026-000012',
  destination_type: 'client',
  destination_name: 'CAMRAIL Bonabéri',
  reason: 'livraison',
  seal_number: 'CM123456',
  vessel_name: null,
  processed: false,
  cancelled_at: null,
};
const move = (id, type, kind, at, extra = {}) => ({
  id,
  seq: id,
  movement_type: type,
  kind,
  movement_datetime: at,
  cancelled_at: null,
  source: 'app',
  user_full_name: 'Alice Admin',
  vehicle_plate: null,
  driver_name: null,
  exit_document: null,
  ...extra,
});
const HISTORY = {
  container: CONTAINER,
  movements: [
    move(1, 'IN', 'arrival', '2026-10-10T07:00:00Z'),
    move(2, 'OUT', 'exit', '2026-10-12T09:30:00Z', { vehicle_plate: 'TRSRLT0018', driver_name: 'Jean Mbarga', exit_document: SLIP }),
    move(3, 'IN', 'return', '2026-10-15T08:00:00Z'),
    move(4, 'OUT', 'exit', '2026-10-19T08:00:00Z', {
      cancelled_at: '2026-10-19T09:00:00Z',
      cancelled_by_full_name: 'Bruno Sup',
      cancel_reason: 'Erreur de saisie',
      exit_document: { ...SLIP, id: 10, document_number: 'BS-2026-000020', cancelled_at: '2026-10-19T09:00:00Z' },
    }),
  ],
  dwell: { started_at: '2026-10-10T07:00:00Z', ended_at: null, minutes: 14700, state: 'on_yard', reconstructed: false },
  summary: { movements: 4, exits: 1, returns: 1, cancelled: 1, slips: 2, cancelled_slips: 1 },
  generated_at: '2026-10-20T11:00:00.000Z',
};

const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\n/g) ?? []).length;
const CLI = path.join(__dirname, '../../../test/pdfTextCli.js');
const text = (buffer) =>
  new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [CLI], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr || err.message)) : resolve(JSON.parse(stdout).join('\n'))
    );
    child.stdin.end(buffer);
  });

describe('formatDuration', () => {
  it.each([
    [0, 'fr', '0 min'],
    [45, 'fr', '45 min'],
    [60, 'fr', '1 h'],
    [125, 'fr', '2 h 05 min'],
    [1440, 'fr', '1 j'],
    [14700, 'fr', '10 j 5 h'],
    [14700, 'en', '10 d 5 h'],
    [125, 'en', '2 h 05 min'],
  ])('%i minutes (%s) → %s', (minutes, language, expected) => {
    expect(formatDuration(minutes, language)).toBe(expected);
  });

  it('is empty for an unknown duration', () => {
    expect(formatDuration(null, 'fr')).toBeNull();
  });
});

describe('buildHistoryRows', () => {
  it('describes each movement: kind, date (Douala), transport, slip and destination, author', () => {
    const rows = buildHistoryRows(HISTORY, 'fr');

    expect(rows[0]).toMatchObject({ index: '1', movement: 'Arrivée (IN)', date: '10/10/2026 08:00', transport: '', author: 'Alice Admin', cancelled: false });
    expect(rows[1]).toMatchObject({ movement: 'Sortie (OUT)', transport: 'TRSRLT0018\nJean Mbarga' });
    expect(rows[1].details).toBe('Bon BS-2026-000012\nVers CAMRAIL Bonabéri (Livraison)\nPlomb CM123456');
    expect(rows[2].movement).toBe('Retour (IN)');
    expect(rows[3]).toMatchObject({ cancelled: true });
    expect(rows[3].details).toBe('Bon BS-2026-000020 (annulé)\nVers CAMRAIL Bonabéri (Livraison)\nPlomb CM123456\nANNULÉ le 19/10/2026 10:00 par Bruno Sup\nMotif : Erreur de saisie');
  });

  it('says when an exit has no slip (recorded before slips existed)', () => {
    const rows = buildHistoryRows({ ...HISTORY, movements: [move(2, 'OUT', 'exit', '2026-10-12T09:30:00Z')] }, 'fr');
    expect(rows[0].details).toBe('Sans bon de sortie (sortie antérieure aux bons)');
  });

  it('says when the history was taken over by the migration, and in English', () => {
    const rows = buildHistoryRows({ ...HISTORY, movements: [move(1, 'IN', 'arrival', '2026-10-10T07:00:00Z', { source: 'migration', user_full_name: null })] }, 'en');
    expect(rows[0]).toMatchObject({ movement: 'Arrival (IN)', date: '10 Oct 2026 08:00', author: 'Not recorded', details: 'Taken over from the former history' });
  });
});

describe('historyFileName', () => {
  it('names the file after the container', () => {
    expect(historyFileName(CONTAINER)).toBe('historique-MSCU1234567.pdf');
  });
});

describe('renderContainerHistory', () => {
  it('writes the identity, the dwell time, the counters and every movement, with page numbers', async () => {
    const buffer = await renderContainerHistory(HISTORY, { language: 'fr', generatedBy: 'Alice Admin' });
    const content = await text(buffer);

    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(buffer)).toBe(1);
    [
      'HISTORIQUE DU CONTENEUR',
      'MSCU1234567',
      'SOCAMAR TRANSIT SARL',
      '+237699000111',
      'LT1400002',
      'Temps de séjour',
      '10 j 5 h',
      'En cours : sur le parc depuis le 10/10/2026 08:00',
      'dont 1 annulé(s)',
      'Bon BS-2026-000012',
      'Motif : Erreur de saisie',
      'Généré le 20/10/2026 12:00 par Alice Admin',
      'Page 1 / 1',
    ].forEach((expected) => expect(content).toContain(expected));
  });

  it('runs over several pages for a long history, repeating the table header, the phone never cut', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      move(index + 1, index % 2 ? 'OUT' : 'IN', index === 0 ? 'arrival' : index % 2 ? 'exit' : 'return', new Date(Date.UTC(2026, 0, 1 + index)).toISOString(), {
        exit_document: index % 2 ? { ...SLIP, destination_name: 'Entrepôt '.repeat(30) } : null,
      })
    );
    const buffer = await renderContainerHistory({ ...HISTORY, movements: many, summary: { ...HISTORY.summary, movements: 30 } }, { language: 'en' });
    const content = await text(buffer);
    const pages = pageCount(buffer);

    expect(pages).toBeGreaterThan(1);
    expect(content).toContain(`Page ${pages} / ${pages}`);
    expect(content.match(/Recorded by/g)).toHaveLength(pages);
    // Le téléphone tient sur sa propre ligne, entier.
    expect(content.split(/\n/)).toContain('+237699000111');
  });

  it('says there is no movement, and that the dwell time cannot be measured without arrival', async () => {
    const content = await text(await renderContainerHistory({ ...HISTORY, movements: [], dwell: null, summary: { movements: 0, exits: 0, returns: 0, cancelled: 0, slips: 0, cancelled_slips: 0 } }, { language: 'fr' }));
    expect(content).toContain('Aucun mouvement.');
    expect(content).toContain('Non mesurable');
  });
});
