// Tiers et catalogue : règles vérifiées avant l'écriture, sur une transaction simulée (aucune base).
jest.mock('../../config/db', () => jest.fn());

const thirdPartyModel = require('../thirdPartyModel');
const billingItemModel = require('../billingItemModel');

// Transaction simulée : chaque appel trx(table) renvoie une requête chaînable ; first() consomme une file.
function fakeTrx({ firsts = [], returning = [], rawRows = [{ max: '0' }] } = {}) {
  const queue = [...firsts];
  const queries = [];
  const trx = jest.fn((table) => {
    const query = {
      table,
      where: jest.fn().mockReturnThis(),
      whereNot: jest.fn().mockReturnThis(),
      forUpdate: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      del: jest.fn().mockResolvedValue(1),
      returning: jest.fn().mockResolvedValue(returning),
      first: jest.fn(async () => queue.shift()),
    };
    queries.push(query);
    return query;
  });
  trx.raw = jest.fn(async () => ({ rows: rawRows }));
  trx.queries = queries;
  return trx;
}

const ADMIN = { id: 1 };

describe('thirdPartyModel.create', () => {
  it('generates the next TIE code and stores the comparison key of the name', async () => {
    const trx = fakeTrx({ firsts: [undefined], returning: [{ id: 3, code: 'TIE0005' }], rawRows: [{ max: '4' }] });
    await thirdPartyModel.create({ name: '  Trésor  public ', kind: 'tresor', niu: '' }, ADMIN, trx);
    const insert = trx.queries.find((q) => q.insert.mock.calls.length);
    expect(insert.insert).toHaveBeenCalledWith({
      name: 'Trésor  public',
      name_key: 'tresor public',
      kind: 'tresor',
      niu: null,
      code: 'TIE0005',
      created_by: 1,
    });
  });

  it('refuses a duplicate name whatever the case or accents, naming the existing third party', async () => {
    const trx = fakeTrx({ firsts: [{ name: 'Trésor public' }] });
    await expect(thirdPartyModel.create({ name: 'TRESOR PUBLIC', kind: 'tresor' }, ADMIN, trx)).rejects.toMatchObject({
      status: 409,
      message: 'Le tiers « Trésor public » existe déjà.',
    });
  });

  it('refuses a NIU already given to another third party', async () => {
    const trx = fakeTrx({ firsts: [undefined, { name: 'Port Autonome de Kribi' }] });
    await expect(
      thirdPartyModel.create({ name: 'PAK bis', kind: 'port', niu: 'M012345678901A' }, ADMIN, trx)
    ).rejects.toMatchObject({ status: 409, message: 'Le NIU M012345678901A est déjà attribué au tiers « Port Autonome de Kribi ».' });
  });

  it('refuses a name made only of punctuation', async () => {
    await expect(thirdPartyModel.create({ name: '--', kind: 'autre' }, ADMIN, fakeTrx())).rejects.toMatchObject({ status: 400 });
  });
});

describe('thirdPartyModel.update', () => {
  it('returns undefined for an unknown third party, before any uniqueness check', async () => {
    const trx = fakeTrx({ firsts: [undefined] });
    await expect(thirdPartyModel.update(99, { name: 'X Y' }, trx)).resolves.toBeUndefined();
  });
});

describe('billingItemModel.create', () => {
  const debours = {
    code: 'REDEVANCE_PAD',
    label: 'Redevance PAD',
    nature: 'debours',
    account_number: '4711',
    allowed_receipt_types: ['recu_port'],
  };

  it('stores a coherent item with its label key and converts the price from text', async () => {
    const trx = fakeTrx({
      firsts: [{ account_number: '4711' }, undefined, undefined],
      returning: [{ id: 20, ...debours, default_price: '15000' }],
    });
    const item = await billingItemModel.create({ ...debours, default_price: 15000 }, ADMIN, trx);
    expect(item.default_price).toBe(15000);
    const insert = trx.queries.find((q) => q.insert.mock.calls.length);
    expect(insert.insert.mock.calls[0][0]).toMatchObject({ label_key: 'redevance pad', created_by: 1 });
  });

  it('refuses an account that does not match the nature before writing anything', async () => {
    const trx = fakeTrx({ firsts: [{ account_number: '706' }] });
    await expect(billingItemModel.create(debours, ADMIN, trx)).rejects.toMatchObject({ status: 400 });
    expect(trx.queries.some((q) => q.insert.mock.calls.length)).toBe(false);
  });

  it('refuses a label that already exists', async () => {
    const trx = fakeTrx({ firsts: [{ account_number: '4711' }, undefined, { label: 'Redevance PAD' }] });
    await expect(billingItemModel.create(debours, ADMIN, trx)).rejects.toMatchObject({
      status: 409,
      message: 'Le libellé « Redevance PAD » existe déjà.',
    });
  });
});

describe('billingItemModel.update and remove', () => {
  const locked = {
    id: 5,
    code: 'CAUTION',
    nature: 'caution',
    account_number: '275',
    allowed_receipt_types: ['recu_armateur'],
    locked_at: '2026-11-10T08:00:00Z',
  };

  it('refuses to change the nature of a used item (409), whatever the request', async () => {
    const trx = fakeTrx({ firsts: [locked] });
    await expect(billingItemModel.update(5, { nature: 'debours' }, trx)).rejects.toMatchObject({ status: 409 });
  });

  it('lets the label of a used item change', async () => {
    const trx = fakeTrx({ firsts: [locked, undefined], returning: [{ ...locked, label: 'Caution armateur' }] });
    await expect(billingItemModel.update(5, { label: 'Caution armateur' }, trx)).resolves.toMatchObject({ label: 'Caution armateur' });
  });

  it('checks the coherence with the merged values when only the account changes', async () => {
    const trx = fakeTrx({ firsts: [{ ...locked, locked_at: null }, { account_number: '4711' }] });
    await expect(billingItemModel.update(5, { account_number: '4711' }, trx)).rejects.toMatchObject({
      status: 400,
      message: 'Une caution se rattache au compte 275 (dépôts et cautionnements versés).',
    });
  });

  it('refuses to delete a used item and suggests deactivating it', async () => {
    const trx = fakeTrx({ firsts: [locked] });
    await expect(billingItemModel.remove(5, trx)).rejects.toMatchObject({
      status: 409,
      message: 'Libellé déjà utilisé : il ne peut plus être supprimé, désactivez-le.',
    });
  });

  it('returns undefined when deleting an unknown item', async () => {
    await expect(billingItemModel.remove(99, fakeTrx({ firsts: [undefined] }))).resolves.toBeUndefined();
  });
});
