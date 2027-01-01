import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { config } from "./config.js";
import { db } from "./db.js";
import { asyncHandler, HttpError } from "./errors.js";
import { exigerConnexion } from "./lib/auth.js";
import { journal } from "./lib/journal.js";
import { refuserOperateurs } from "./lib/validation.js";
import authRouter from "./routes/auth.js";
import categoriesRouter from "./routes/categories.js";
import dashboardRouter from "./routes/dashboard.js";
import lieuxRouter from "./routes/lieux.js";
import proximitesRouter from "./routes/proximites.js";
import visitesRouter from "./routes/visites.js";
import visiteursRouter from "./routes/visiteurs.js";
import { driver } from "./services/graph.js";
import { lireStatutSync } from "./services/outboxWorker.js";

export const app = express();
// Derrière nginx : l'adresse du client est lue dans X-Forwarded-For.
app.set("trust proxy", "loopback, uniquelocal");
// Analyse simple de l'adresse : « ?ville[$ne]= » reste un texte au lieu de devenir un objet.
app.set("query parser", "simple");

app.use((req, res, next) => {
  req.id = randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
});
// L'API ne sert que du JSON et des fichiers : rien ne doit pouvoir s'y exécuter.
app.use(helmet({
  contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  strictTransportSecurity: config.cookieSecurise ? undefined : false
}));
if (config.origines.length) app.use(cors({ origin: config.origines, credentials: true }));

// Protection CSRF, en plus du cookie SameSite=Strict : un navigateur annonce toujours l'origine d'une écriture.
const autorisees = new Set([new URL(config.urlPublique).origin, ...config.origines]);
app.use((req, _res, next) => {
  const { origin } = req.headers;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || !origin || autorisees.has(origin)) return next();
  // En développement, l'interface peut être ouverte par 127.0.0.1 ou un autre port local.
  if (!config.production && URL.canParse(origin) && ["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) return next();
  next(new HttpError(403, "Origine non autorisée."));
});

const limiter = (limit, windowMs = 60e3) => rateLimit({
  windowMs, limit, standardHeaders: "draft-8", legacyHeaders: false,
  handler: (_req, _res, next) => next(new HttpError(429, "Trop de requêtes. Patientez un instant."))
});

// Vie : le processus répond. Disponibilité : MongoDB est joignable ; Neo4j est signalé sans bloquer, car l'API sait s'en passer.
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.get("/api/health/ready", asyncHandler(async (_req, res) => {
  const [mongo, neo4j] = await Promise.all([
    db.command({ ping: 1 }, { timeoutMS: 3000 }).then(() => true, () => false),
    driver.verifyConnectivity().then(() => true, () => false)
  ]);
  res.status(mongo ? 200 : 503).json({ status: mongo ? (neo4j ? "ok" : "degrade") : "indisponible", mongodb: mongo, neo4j });
}));

app.use("/api", limiter(config.limiteParMinute));
app.use(express.json({ limit: "100kb" }));
app.use((req, _res, next) => { refuserOperateurs(req.body); next(); });
app.use(cookieParser());
// Les réponses sont personnelles : aucun cache partagé ne doit les garder.
app.use("/api", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

app.use("/api/auth", limiter(Math.max(10, Math.round(config.limiteParMinute / 10))), authRouter);
app.use("/api", exigerConnexion);
// Les cinq écrans de gestion.
app.use("/api/lieux", lieuxRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/proximites", proximitesRouter);
app.use("/api/visiteurs", visiteursRouter);
app.use("/api/visites", visitesRouter);
app.use("/api/dashboard", dashboardRouter);
app.get("/api/sync", asyncHandler(async (_req, res) => res.json(await lireStatutSync())));
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Ressource introuvable.")));

// Gestion centralisée des erreurs : l'utilisateur reçoit un message clair, le détail reste dans le journal.
app.use((erreur, req, res, next) => {
  if (res.headersSent) return next(erreur);
  if (erreur instanceof HttpError) return res.status(erreur.status).json({ erreur: erreur.message });
  if (erreur.code === 11000) return res.status(409).json({ erreur: "Cette valeur existe déjà." });
  if (erreur.type === "entity.parse.failed") return res.status(400).json({ erreur: "Corps JSON invalide." });
  if (erreur.type === "entity.too.large") return res.status(413).json({ erreur: "Données trop volumineuses." });
  if (erreur instanceof URIError) return res.status(400).json({ erreur: "Adresse invalide." });
  journal.erreur("Erreur inattendue de l'API.", { erreur, id: req.id });
  if (/^Mongo(ServerSelection|Network)/.test(erreur.name)) return res.status(503).json({ erreur: "La base de données est momentanément indisponible." });
  return res.status(500).json({ erreur: "Une erreur interne est survenue.", reference: req.id });
});
