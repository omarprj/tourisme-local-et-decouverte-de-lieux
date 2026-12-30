import express from "express";
import { db } from "./db.js";
import { asyncHandler, HttpError } from "./errors.js";
import { exigerConnexion, limiterMembres } from "./lib/auth.js";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import dashboardRouter from "./routes/dashboard.js";
import lieuxRouter from "./routes/lieux.js";
import proximitesRouter from "./routes/proximites.js";
import visitesRouter from "./routes/visites.js";
import visiteursRouter from "./routes/visiteurs.js";
import supervisionRouter from "./routes/supervision.js";
import { lireStatutSync } from "./services/outboxWorker.js";

export const app = express();
app.disable("x-powered-by");
// Derrière nginx : l'adresse du client est lue dans X-Forwarded-For.
app.set("trust proxy", "uniquelocal");
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", asyncHandler(async (_req, res) => {
  await db.command({ ping: 1 });
  res.json({ status: "ok" });
}));
app.use("/api/auth", authRouter);
app.use("/api", exigerConnexion, limiterMembres);
app.get("/api/sync", asyncHandler(async (_req, res) => res.json(await lireStatutSync())));
app.use("/api/visiteurs", visiteursRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/lieux", lieuxRouter);
app.use("/api/visites", visitesRouter);
app.use("/api/proximites", proximitesRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/supervision", supervisionRouter);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Ressource introuvable.")));

app.use((erreur, _req, res, _next) => {
  if (erreur instanceof HttpError) return res.status(erreur.status).json({ erreur: erreur.message });
  if (erreur.code === 11000) return res.status(409).json({ erreur: "Cette valeur existe déjà." });
  if (erreur.type === "entity.parse.failed") return res.status(400).json({ erreur: "Corps JSON invalide." });
  console.error("Erreur inattendue de l'API.", erreur);
  return res.status(500).json({ erreur: "Une erreur interne est survenue." });
});
