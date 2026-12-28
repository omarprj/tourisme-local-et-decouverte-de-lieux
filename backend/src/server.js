import "dotenv/config";
import { app } from "./app.js";
import { client, connectDb } from "./db.js";
import { seedDemo } from "./seed.js";
import { driver } from "./services/graph.js";
import { demarrerWorker } from "./services/outboxWorker.js";

const port = Number(process.env.PORT ?? 3000);
await connectDb();
await seedDemo();
demarrerWorker();
const server = app.listen(port, "0.0.0.0", () => console.log(`API tourisme disponible sur le port ${port}.`));

function arreter() {
  server.close(async () => {
    await Promise.all([client.close(), driver.close()]);
    process.exit(0);
  });
}
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
