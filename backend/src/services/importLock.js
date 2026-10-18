// Un seul import réel à la fois, quelle que soit la route : deux imports simultanés du même
// fichier pourraient créer deux fois le même client ou booking. Les aperçus n'écrivent rien et
// restent possibles pendant un import.
let busy = false;

/** Réserve le verrou ; false s'il est déjà pris. */
function acquire() {
  if (busy) return false;
  busy = true;
  return true;
}

function release() {
  busy = false;
}

module.exports = { acquire, release };
