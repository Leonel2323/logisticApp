// État d'un enregistrement relevé pour le journal (avant / après une modification, avant une
// suppression) : la ligne telle qu'en base et son auteur, pour la notification à l'auteur.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const containerModel = require('../containerModel');
const clientModel = require('../clientModel');
const vehicleModel = require('../vehicleModel');
const driverModel = require('../driverModel');

beforeEach(() => db.fake.reset());

describe('findForAudit', () => {
  it('reads a container with its creator column', async () => {
    db.fake.when(/from "containers"/, [{ id: 5, container_number: 'MSCU1234567', created_by: 3 }]);

    await expect(containerModel.findForAudit(5)).resolves.toEqual({ id: 5, container_number: 'MSCU1234567', created_by: 3 });
    expect(db.fake.sql()).toEqual(['select * from "containers" where "id" = $1 limit $2']);
  });

  it.each([
    ['client', clientModel, 'clients', 'client.create', 'select * from "clients" where "id" = $1 limit $2'],
    ['vehicle', vehicleModel, 'vehicles', 'vehicle.create', 'select * from "vehicles" where "id" = $1 and "deleted_at" is null limit $2'],
    ['driver', driverModel, 'drivers', 'driver.create', 'select * from "drivers" where "id" = $1 and "deleted_at" is null limit $2'],
  ])('reads a %s and takes its creator from the journal (its creation entry)', async (_name, model, table, action, select) => {
    db.fake.when(new RegExp(`from "${table}"`), [{ id: 12, name: 'X' }]).when(/from "audit_logs"/, [{ user_id: 4 }]);

    await expect(model.findForAudit(12)).resolves.toEqual({ id: 12, name: 'X', created_by: 4 });
    const [row, creator] = db.fake.sql();
    expect(row).toBe(select);
    expect(creator).toContain('from "audit_logs"');
    expect(db.fake.find(/from "audit_logs"/)[0].bindings).toEqual([table, '12', action, 1]);
  });

  it('has no creator for a record without creation entry (imported), and nothing for a missing record', async () => {
    db.fake.when(/from "clients"/, [{ id: 12 }], { once: true });

    await expect(clientModel.findForAudit(12)).resolves.toEqual({ id: 12, created_by: null });
    await expect(clientModel.findForAudit(99)).resolves.toBeNull();
    expect(db.fake.find(/from "audit_logs"/)).toHaveLength(1);
  });
});
