// Réveil du serveur (hébergement gratuit Render : mise en veille après 15 min sans trafic, réveil ~1 min).
// Une requête lente n'est attribuée au réveil que si le serveur a pu s'endormir : aucune réponse reçue
// depuis l'ouverture de la page, ou dernière réponse trop ancienne. Un export ou un import long pendant
// une session active n'affiche donc jamais « Le serveur démarre ». Aucun délai d'abandon n'est ajouté :
// la requête continue normalement, seul un message rassure pendant l'attente.

export const SLOW_REQUEST_MS = 3000;
// Un peu moins que les 15 minutes de Render : le doute profite à l'affichage du message.
export const SLEEP_AFTER_IDLE_MS = 14 * 60 * 1000;

export function createServerWake() {
  let nextId = 0;
  let lastResponseAt = null;
  const timers = new Map(); // requêtes en cours qui ont pu trouver le serveur endormi
  const slow = new Set(); // parmi elles, celles qui attendent déjà depuis plus de SLOW_REQUEST_MS
  const listeners = new Set();

  const isWaking = () => slow.size > 0;

  function update(change) {
    const before = isWaking();
    change();
    if (isWaking() !== before) listeners.forEach((listener) => listener());
  }

  function mayBeAsleep() {
    return lastResponseAt === null || Date.now() - lastResponseAt > SLEEP_AFTER_IDLE_MS;
  }

  /** Début d'une requête : renvoie son identifiant (à passer à finish). */
  function start() {
    nextId += 1;
    const id = nextId;
    if (mayBeAsleep()) {
      timers.set(
        id,
        setTimeout(() => update(() => slow.add(id)), SLOW_REQUEST_MS)
      );
    }
    return id;
  }

  /** Fin d'une requête. reachedServer : une réponse HTTP est arrivée (même une erreur 4xx/5xx). */
  function finish(id, { reachedServer }) {
    update(() => {
      if (timers.has(id)) {
        clearTimeout(timers.get(id));
        timers.delete(id);
        slow.delete(id);
      }
      if (reachedServer) {
        lastResponseAt = Date.now();
        // Le serveur est éveillé : les autres requêtes en cours ne sont plus des réveils.
        timers.forEach((timer) => clearTimeout(timer));
        timers.clear();
        slow.clear();
      }
    });
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { start, finish, subscribe, isWaking };
}

/** Instance partagée par les clients HTTP de l'application et le message à l'écran. */
export const serverWake = createServerWake();

/** Suit toutes les requêtes d'une instance axios. */
export function installWakeTracking(instance, wake = serverWake) {
  instance.interceptors.request.use((config) => {
    config.wakeId = wake.start();
    return config;
  });
  instance.interceptors.response.use(
    (response) => {
      wake.finish(response.config?.wakeId, { reachedServer: true });
      return response;
    },
    (error) => {
      wake.finish(error?.config?.wakeId, { reachedServer: Boolean(error?.response) });
      return Promise.reject(error);
    }
  );
  return instance;
}
