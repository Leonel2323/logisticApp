// Arrêt propre du serveur (redéploiement Render : SIGTERM ; Ctrl+C en local : SIGINT).
// Plus de nouvelles connexions, les requêtes en cours se terminent, le pool de la base est fermé,
// puis le processus sort. Au-delà du délai, sortie forcée pour ne jamais bloquer un déploiement.

const DEFAULT_TIMEOUT_MS = 10_000;

function createShutdown({ server, db, log = console, exit = process.exit, timeoutMs = DEFAULT_TIMEOUT_MS, setTimer = setTimeout }) {
  let running = null;

  return function shutdown(signal) {
    if (running) return running;

    log.info(`Arrêt demandé (${signal}) : fin des requêtes en cours, puis fermeture.`);
    const timer = setTimer(() => {
      log.error(`Arrêt forcé : requêtes encore en cours après ${timeoutMs} ms.`);
      exit(1);
    }, timeoutMs);
    // Le minuteur ne doit pas, à lui seul, garder le processus en vie.
    timer?.unref?.();

    running = (async () => {
      let code = 0;
      try {
        await new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          // Connexions « keep-alive » inactives : fermées tout de suite (sinon close attendrait leur expiration).
          server.closeIdleConnections?.();
        });
      } catch (error) {
        log.error(`Fermeture du serveur impossible : ${error.message}`);
        code = 1;
      }
      try {
        await db.destroy();
      } catch (error) {
        log.error(`Fermeture de la base impossible : ${error.message}`);
        code = 1;
      }
      exit(code);
    })();
    return running;
  };
}

/** Branche l'arrêt propre sur SIGTERM et SIGINT. */
function registerShutdown(proc, shutdown) {
  ['SIGTERM', 'SIGINT'].forEach((signal) => proc.on(signal, () => shutdown(signal)));
}

module.exports = { createShutdown, registerShutdown, DEFAULT_TIMEOUT_MS };
