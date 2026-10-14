// Compteur des numéros de booking attribués par l'application (BK0001, BK0002…).
// Séquence dédiée plutôt que « plus grand numéro + 1 » :
// - les bookings importés gardent leur numéro (dont des BK1400092…) sans
//   décaler la numérotation de l'application ;
// - nextval est atomique : deux créations simultanées n'obtiennent jamais le
//   même numéro (un numéro déjà pris par un import est sauté par bookingModel).
// Un numéro tiré par une création qui échoue ensuite n'est pas réutilisé (trou
// possible dans la suite, comme toute séquence PostgreSQL).
exports.up = async function (knex) {
  await knex.schema.raw('CREATE SEQUENCE IF NOT EXISTS booking_number_seq AS integer START WITH 1 MINVALUE 1;');
  await knex.schema.raw(
    "COMMENT ON SEQUENCE booking_number_seq IS 'Numéros BKnnnn attribués par l''application (bookings importés exclus).';"
  );
};

exports.down = async function (knex) {
  await knex.schema.raw('DROP SEQUENCE IF EXISTS booking_number_seq;');
};
