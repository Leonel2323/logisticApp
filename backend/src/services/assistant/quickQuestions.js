// Questions rapides : une route et une phrase fixe, sans le modèle. Elles restent disponibles quand le quota
// gratuit de Gemini est épuisé ou que le service est en panne. Réponses éphémères : jamais enregistrées dans
// une conversation (leurs valeurs réelles ne doivent pas repartir vers le modèle avec l'historique).

const { hasPermission } = require('../../config/permissions');
const { formatValue } = require('./tokenMap');

const ALERT_LABELS = {
  fr: {
    bookings_en_retard: 'bookings en retard',
    bookings_echeance_proche: 'bookings à échéance proche',
    bookings_sans_echeance: 'bookings sans échéance',
    bookings_surcharges: 'bookings surchargés',
    sorties_a_finaliser: 'sorties à finaliser',
    conteneurs_sans_client: 'conteneurs sans client',
    factures_impayees: 'factures impayées',
    pieces_manquantes: 'pièces manquantes',
    cautions_a_recuperer: 'cautions à récupérer',
  },
  en: {
    bookings_en_retard: 'late bookings',
    bookings_echeance_proche: 'bookings due soon',
    bookings_sans_echeance: 'bookings without an end date',
    bookings_surcharges: 'over-attached bookings',
    sorties_a_finaliser: 'exits to finalise',
    conteneurs_sans_client: 'containers without a client',
    factures_impayees: 'unpaid invoices',
    pieces_manquantes: 'missing receipts',
    cautions_a_recuperer: 'deposits to recover',
  },
};

const UNAVAILABLE = { fr: 'Cette information n’est pas disponible pour votre compte.', en: 'This information is not available for your account.' };

const n = (value, lang) => formatValue('N', value, lang);
// Français : 0 et 1 au singulier ; anglais : 1 seulement.
const singular = (value, lang) => (lang === 'en' ? Number(value) === 1 : Math.abs(Number(value)) < 2);

const QUESTIONS = [
  {
    key: 'alertes',
    permissions: ['dashboard:read'],
    async run(call, lang) {
      const data = await call('/dashboard/operations/alerts');
      if (data?.total == null) return null;
      const open = (data.alerts || []).filter((alert) => alert.count > 0);
      const list = open.map((alert) => `${ALERT_LABELS[lang][alert.key] || alert.key} (${n(alert.count, lang)})`).join(', ');
      if (lang === 'en') return { text: `${n(data.total, lang)} open ${singular(data.total, lang) ? 'alert' : 'alerts'}${list ? `: ${list}` : ''}.`, href: '/dashboard' };
      return { text: `${n(data.total, lang)} ${singular(data.total, lang) ? 'alerte ouverte' : 'alertes ouvertes'}${list ? ` : ${list}` : ''}.`, href: '/dashboard' };
    },
  },
  {
    key: 'retards',
    permissions: ['dashboard:read'],
    async run(call, lang) {
      const bookings = (await call('/dashboard/operations'))?.bookings;
      if (!bookings) return null;
      const late = bookings.par_statut?.retard ?? 0;
      const containers = bookings.conteneurs_en_retard ?? 0;
      const text =
        lang === 'en'
          ? `${n(late, lang)} late ${singular(late, lang) ? 'booking' : 'bookings'}, with ${n(containers, lang)} ${singular(containers, lang) ? 'container' : 'containers'} still to collect.`
          : `${n(late, lang)} ${singular(late, lang) ? 'booking' : 'bookings'} en retard, avec ${n(containers, lang)} ${singular(containers, lang) ? 'conteneur' : 'conteneurs'} encore à enlever.`;
      return { text, href: '/bookings?status=retard' };
    },
  },
  {
    key: 'parc',
    permissions: ['dashboard:read'],
    async run(call, lang) {
      const yard = (await call('/dashboard/operations'))?.containers?.sur_parc;
      if (!yard) return null;
      const average = yard.sejour_moyen_jours == null ? null : formatValue('X', yard.sejour_moyen_jours, lang);
      const count = `${n(yard.total, lang)} ${lang === 'en' ? (singular(yard.total, lang) ? 'container' : 'containers') : singular(yard.total, lang) ? 'conteneur' : 'conteneurs'}`;
      const text =
        lang === 'en'
          ? `${count} on the yard${average ? `, with an average stay of ${average} days` : ''}.`
          : `${count} sur le parc${average ? `, pour un séjour moyen de ${average} jours` : ''}.`;
      return { text, href: '/containers?movement=IN' };
    },
  },
  {
    key: 'sorties',
    permissions: ['dashboard:read'],
    async run(call, lang) {
      const containers = (await call('/dashboard/operations'))?.containers;
      if (!containers) return null;
      const pending = containers.par_statut?.en_cours ?? 0;
      const text =
        lang === 'en'
          ? `${n(pending, lang)} exited ${singular(pending, lang) ? 'container is' : 'containers are'} waiting to be processed.`
          : `${n(pending, lang)} ${singular(pending, lang) ? 'conteneur sorti attend' : 'conteneurs sortis attendent'} d’être traité${singular(pending, lang) ? '' : 's'}.`;
      return { text, href: '/containers?status=en_cours' };
    },
  },
  {
    key: 'permis',
    permissions: ['drivers:read'],
    async run(call, lang) {
      const stats = await call('/drivers/stats');
      if (stats?.expiring_permits == null) return null;
      const soon = stats.expiring_permits;
      const expired = stats.expired_permits ?? 0;
      const days = n(stats.expiring_days, lang);
      const text =
        lang === 'en'
          ? `${n(soon, lang)} ${singular(soon, lang) ? 'licence expires' : 'licences expire'} within ${days} days; ${n(expired, lang)} ${singular(expired, lang) ? 'has' : 'have'} already expired.`
          : `${n(soon, lang)} permis ${singular(soon, lang) ? 'expire' : 'expirent'} dans les ${days} jours ; ${n(expired, lang)} ${singular(expired, lang) ? 'est déjà expiré' : 'sont déjà expirés'}.`;
      return { text, href: '/drivers' };
    },
  },
  {
    key: 'encaisser',
    permissions: ['dashboard:read', 'billing:read'],
    async run(call, lang) {
      const billing = (await call('/dashboard/operations'))?.facturation;
      if (!billing) return null;
      const amount = formatValue('M', billing.reste_a_encaisser ?? 0, lang);
      const debtors = billing.debiteurs?.count ?? 0;
      const text =
        lang === 'en'
          ? `${amount} still to collect, from ${n(debtors, lang)} ${singular(debtors, lang) ? 'client' : 'clients'}.`
          : `${amount} ${singular(billing.reste_a_encaisser ?? 0, lang) ? 'reste' : 'restent'} à encaisser, chez ${n(debtors, lang)} ${singular(debtors, lang) ? 'client' : 'clients'}.`;
      return { text, href: '/facturation/dossiers' };
    },
  },
];

const allowed = (user, question) => question.permissions.every((permission) => hasPermission(user, permission));

/** Questions rapides accessibles à ce compte (clés, traduites par l'interface). */
function quickQuestionsFor(user) {
  return QUESTIONS.filter((question) => allowed(user, question)).map(({ key }) => ({ key }));
}

/**
 * @returns {Promise<{ key: string, text: string, sources: { key: string, href: string }[], data_as_of: string }>}
 */
async function runQuick(key, { user, call, lang }) {
  const question = QUESTIONS.find((candidate) => candidate.key === key);
  if (!question || !allowed(user, question)) {
    const err = new Error('Question rapide introuvable.');
    err.status = 404;
    throw err;
  }
  const answer = await question.run(call, lang === 'en' ? 'en' : 'fr');
  const dataAsOf = new Date().toISOString();
  if (!answer) return { key, text: UNAVAILABLE[lang] || UNAVAILABLE.fr, sources: [], data_as_of: dataAsOf };
  return { key, text: answer.text, sources: [{ key: 'screen', href: answer.href }], data_as_of: dataAsOf };
}

const QUICK_KEYS = Object.freeze(QUESTIONS.map((question) => question.key));

module.exports = { QUICK_KEYS, quickQuestionsFor, runQuick };
