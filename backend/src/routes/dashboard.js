// Dashboard du cahier des charges : statistiques MongoDB et découvertes Neo4j.
import { Router } from "express";
import { asyncHandler, HttpError } from "../errors.js";
import { journal } from "../lib/journal.js";
import { lireFiltres, statistiques } from "../services/dashboardService.js";
import { decouvrir } from "../services/decouverteService.js";

const router = Router();

router.get("/", asyncHandler(async (req, res) => res.json(await statistiques(lireFiltres(req.query)))));

router.post("/neo4j", asyncHandler(async (req, res) => {
  try {
    res.json({ neo4jDisponible: true, ...await decouvrir(req.body ?? {}) });
  } catch (erreur) {
    if (erreur instanceof HttpError || erreur.name?.startsWith("Mongo")) throw erreur;
    journal.alerte("Neo4j indisponible.", { erreur });
    res.json({ neo4jDisponible: false, message: "Neo4j est indisponible : les suggestions sont en attente de mise à jour." });
  }
}));

export default router;
