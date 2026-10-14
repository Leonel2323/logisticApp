// Téléphones clients au standard international E.164 (+237699001122).
// 1) Conversion des numéros existants ("+237 699001122", "699001122"…) ; sans
//    indicatif, le numéro est camerounais. Un numéro inconvertible arrête la
//    migration (transaction annulée) au lieu d'être perdu en silence.
// 2) Contraintes CHECK : la base refuse tout autre format.
//
// Logique recopiée ici volontairement (pas de require de src/utils) : une
// migration doit rester figée même si le code applicatif évolue.
const { parsePhoneNumberFromString } = require('libphonenumber-js');

const E164 = '^\\+[1-9][0-9]{7,14}$';

function toE164(value) {
  const phone = parsePhoneNumberFromString(value.trim(), 'CM');
  return phone?.isValid() ? phone.number : null;
}

exports.up = async function (knex) {
  const clients = await knex('clients')
    .whereNotNull('phone')
    .orWhereNotNull('phone_2')
    .select('id', 'phone', 'phone_2');

  const invalid = [];
  for (const client of clients) {
    const changes = {};
    ['phone', 'phone_2'].forEach((field) => {
      if (client[field] == null) return;
      const phone = client[field].trim() ? toE164(client[field]) : null;
      if (client[field].trim() && !phone) invalid.push(`client #${client.id} (${field})`);
      else if (phone !== client[field]) changes[field] = phone;
    });
    if (Object.keys(changes).length > 0) {
      // eslint-disable-next-line no-await-in-loop
      await knex('clients').where({ id: client.id }).update(changes);
    }
  }
  if (invalid.length > 0) {
    throw new Error(`Numéros inconvertibles au format E.164 : ${invalid.join(', ')}. Corrigez-les puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE clients ADD CONSTRAINT clients_phone_e164_check
      CHECK (phone IS NULL OR phone ~ '${E164}');
    ALTER TABLE clients ADD CONSTRAINT clients_phone_2_e164_check
      CHECK (phone_2 IS NULL OR phone_2 ~ '${E164}');
  `);
};

// Retire les contraintes ; les numéros restent au format E.164 (l'ancienne
// mise en forme n'est pas restituable, et E.164 reste valide sans contrainte).
exports.down = async function (knex) {
  await knex.schema.raw(`
    ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_phone_2_e164_check;
    ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_phone_e164_check;
  `);
};
