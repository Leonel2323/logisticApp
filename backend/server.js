const env = require('./src/config/env');
const { checkProductionEnv } = require('./src/config/productionEnv');

function main() {
  // Production : configuration vérifiée avant tout (aucune valeur secrète n'est affichée).
  if (env.nodeEnv === 'production') {
    const problems = checkProductionEnv(process.env);
    if (problems.length > 0) {
      console.error(`Démarrage refusé : configuration de production incomplète (${problems.length} problème(s)).`);
      problems.forEach((problem) => console.error(`- ${problem}`));
      // exitCode plutôt que process.exit() : les messages sont écrits en entier avant la sortie.
      process.exitCode = 1;
      return;
    }
  }

  const app = require('./src/app');
  const db = require('./src/config/db');
  const { createShutdown, registerShutdown } = require('./src/utils/gracefulShutdown');

  const server = app.listen(env.port, () => {
    console.log(`FORTRANS backend listening on port ${server.address().port} [${env.nodeEnv}]`);
  });
  registerShutdown(process, createShutdown({ server, db }));
}

main();
