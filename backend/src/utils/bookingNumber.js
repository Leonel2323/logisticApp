// Numéros de booking attribués par l'application : BK0001, BK0002… tirés d'une
// séquence PostgreSQL dédiée (migration 20261015000004). Les bookings importés
// gardent leur propre numéro (ZU1400003, BK1400092…) : un « plus grand + 1 »
// partirait de ces numéros importés, la séquence non.
const BOOKING_NUMBER_PREFIX = 'BK';
const BOOKING_NUMBER_DIGITS = 4;
const BOOKING_NUMBER_SEQUENCE = 'booking_number_seq';

/** 7 → "BK0007" ; au-delà de 9999, le numéro s'allonge ("BK10000"). */
function formatBookingNumber(number) {
  return `${BOOKING_NUMBER_PREFIX}${String(number).padStart(BOOKING_NUMBER_DIGITS, '0')}`;
}

module.exports = { BOOKING_NUMBER_PREFIX, BOOKING_NUMBER_SEQUENCE, formatBookingNumber };
