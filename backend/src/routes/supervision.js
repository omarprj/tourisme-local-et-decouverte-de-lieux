import { Router } from "express";
import { asyncHandler, HttpError } from "../errors.js";
import { viderGraphe } from "../services/graph.js";
import { lireStatutSync } from "../services/outboxWorker.js";
import { comparerIndex, etatPlateforme } from "../services/supervisionService.js";
import { enfilerToutLeGraphe } from "../services/syncQueue.js";

const router = Router();
let reconstruction = false;

router.get("/", asyncHandler(async (_req, res) => res.json(await etatPlateforme())));
router.get("/index", asyncHandler(async (_req, res) => res.json(await comparerIndex())));
router.post("/reconstruire", asyncHandler(async (_req, res) => {
  if (reconstruction || (await lireStatutSync()).enAttente) {
    throw new HttpError(409, "Une synchronisation est déjà en cours.");
  }
  reconstruction = true;
  try {
    // Si Neo4j est arrêté, on s'arrête avant de mettre quoi que ce soit en file.
    await viderGraphe().catch(() => {
      throw new HttpError(503, "Neo4j est indisponible : reconstruction impossible.");
    });
    res.status(202).json({ operations: await enfilerToutLeGraphe() });
  } finally {
    reconstruction = false;
  }
}));

export default router;
