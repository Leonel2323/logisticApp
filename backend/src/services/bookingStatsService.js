const ALMOST_DONE_PCT = 80;

function percentage(done, planned) {
  return planned === 0 ? 0 : Math.round((done / planned) * 100);
}

function withBalance({ qte_bk, qte_enl }) {
  const solde = qte_bk - qte_enl;
  return { qte_bk, qte_enl, solde, pct: percentage(qte_enl, qte_bk) };
}

/**
 * Construit la réponse de GET /bookings/:id/stats à partir des lignes agrégées
 * par type renvoyées par bookingModel.getStats (une ligne par type, booking
 * répété sur chaque ligne). Retourne null si aucune ligne (booking introuvable).
 */
function buildBookingStats(rows) {
  if (!rows || rows.length === 0) return null;

  const [first] = rows;

  const details = rows.map((row) => ({ type: row.type, ...withBalance(row) }));

  // Par type : conteneurs rattachés (qte_bk), enlevés, à traiter. Au total, QTE_BK est la
  // quantité prévue par la réservation quand elle est connue ; sinon (bookings anciens ou
  // importés), le nombre de conteneurs rattachés, comme avant.
  const attached = details.reduce((sum, detail) => sum + detail.qte_bk, 0);
  const processed = details.reduce((sum, detail) => sum + detail.qte_enl, 0);
  const planned = first.planned_quantity == null ? null : Number(first.planned_quantity);
  const expected = Math.max(planned ?? 0, attached);
  const solde = expected - processed;
  const total = { qte_bk: planned ?? attached, attached, qte_enl: processed, solde, pct: percentage(processed, expected) };
  const isLate = solde > 0 && first.is_past_end_date === true;
  const daysPastEnd = Number(first.days_past_end) || 0;

  return {
    booking: {
      id: first.id,
      booking_number: first.booking_number,
      shipping_company: first.shipping_company,
      client: first.client_id ? { id: first.client_id, name: first.client_name } : null,
      start_date: first.start_date,
      end_date: first.end_date,
      status: first.status,
      planned_quantity: planned,
      created_by: first.created_by ?? null,
      // Jours écoulés depuis la date de fin ; « retard » seulement s'il reste à enlever.
      days_past_end: daysPastEnd,
      days_late: isLate ? daysPastEnd : 0,
    },
    details,
    total,
    alerts: {
      is_late: isLate,
      is_almost_done: solde > 0 && total.pct >= ALMOST_DONE_PCT,
      is_empty: attached === 0,
      // Plus de conteneurs rattachés que prévus : signalé, aucun conteneur n'est détaché.
      is_over_planned: planned !== null && attached > planned,
    },
  };
}

module.exports = { buildBookingStats };
