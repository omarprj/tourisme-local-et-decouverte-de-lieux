import { app } from "./app.js";
import { config, verifierConfiguration } from "./config.js";
import { client, connectDb } from "./db.js";
import { journal } from "./lib/journal.js";
import { migrer } from "./migrations.js";
import { seedDemo } from "./seed.js";
import { assurerAdministrateur } from "./services/compteService.js";
import { driver } from "./services/graph.js";
import { arreterWorker, demarrerWorker } from "./services/outboxWorker.js";

try {
  verifierConfiguration();
} catch (erreur) {
  console.error(erreur.message);
  process.exit(1);
}
await connectDb();
await seedDemo();
await migrer();
await assurerAdministrateur();
demarrerWorker();
const server = app.listen(config.port, "0.0.0.0", () => journal.info(`API tourisme disponible sur le port ${config.port}.`));

let arret = false;
function arreter() {
  if (arret) return;
  arret = true;
  journal.info("Arrêt de l'API.");
  // Une connexion gardée ouverte par un navigateur ne doit pas bloquer l'arrêt.
  setTimeout(() => process.exit(0), 8000).unref();
  server.close(async () => {
    await arreterWorker();
    await Promise.all([client.close(), driver.close()]);
    process.exit(0);
  });
}
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
