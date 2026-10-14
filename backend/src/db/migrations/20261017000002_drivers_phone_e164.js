// Téléphones chauffeurs au standard international E.164 (+237699001122), comme les clients.
// 1) Conversion des numéros existants ("+237 699001122", "699 00 11 22"…) ; sans
//    indicatif, le numéro est camerounais. Un numéro inconvertible arrête la
//    migration (transaction annulée) au lieu d'être perdu en silence ; une chaîne
//    vide devient NULL.
// 2) Contrainte CHECK : la base refuse tout autre format.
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
  const drivers = await knex('drivers').whereNotNull('phone').select('id', 'phone');

  const invalid = [];
  for (const driver of drivers) {
    const raw = driver.phone.trim();
    const phone = raw ? toE164(raw) : null;
    if (raw && !phone) invalid.push(`chauffeur #${driver.id}`);
    else if (phone !== driver.phone) {
      // eslint-disable-next-line no-await-in-loop
      await knex('drivers').where({ id: driver.id }).update({ phone });
    }
  }
  if (invalid.length > 0) {
    throw new Error(`Numéros inconvertibles au format E.164 : ${invalid.join(', ')}. Corrigez-les puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE drivers ADD CONSTRAINT drivers_phone_e164_check
      CHECK (phone IS NULL OR phone ~ '${E164}');
  `);
};

// Retire la contrainte ; les numéros restent au format E.164 (l'ancienne mise en
// forme n'est pas restituable, et E.164 reste valide sans contrainte).
exports.down = async function (knex) {
  await knex.schema.raw('ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_phone_e164_check;');
};
