import "dotenv/config";
import express from "express";
import { connectDb, client } from "./db.js";
import { HttpError } from "./errors.js";
import lieuxRouter from "./routes/lieux.js";
import visitesRouter from "./routes/visites.js";
import visiteursRouter from "./routes/visiteurs.js";
import categoriesRouter from "./routes/categories.js";
import proximitesRouter from "./routes/proximites.js";
import dashboardRouter from "./routes/dashboard.js";
import authRouter from "./routes/auth.js";
import { demarrerWorker, fermerNeo4j } from "./services/outboxWorker.js";
import { seedDemo } from "./seed.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", database: "g08_tourisme" });
});
app.use("/api/auth", authRouter);
app.use("/api/visiteurs", visiteursRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/lieux", lieuxRouter);
app.use("/api/visites", visitesRouter);
app.use("/api/proximites", proximitesRouter);
app.use("/api/dashboard", dashboardRouter);

app.use((erreur, _req, res, _next) => {
  if (erreur instanceof HttpError) {
    return res.status(erreur.status).json({ erreur: erreur.message });
  }
  if (erreur instanceof SyntaxError && "body" in erreur) {
    return res.status(400).json({ erreur: "Le corps JSON de la requête est invalide." });
  }
  console.error("Erreur inattendue de l’API.", erreur);
  return res.status(500).json({ erreur: "Une erreur interne est survenue." });
});

const port = Number(process.env.PORT ?? 3000);
await connectDb();
await seedDemo();
demarrerWorker();
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`API tourisme disponible sur le port ${port}.`);
});

async function arreter() {
  server.close(async () => {
    await Promise.all([client.close(), fermerNeo4j()]);
    process.exit(0);
  });
}

process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
