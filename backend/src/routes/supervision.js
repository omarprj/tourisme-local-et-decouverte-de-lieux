import { Router } from "express";
import { db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { viderGraphe } from "../services/graph.js";
import { lireStatutSync, relancerEchecs } from "../services/outboxWorker.js";
import { comparerIndex, etatPlateforme } from "../services/supervisionService.js";
import { enfilerToutLeGraphe } from "../services/syncQueue.js";

const router = Router();
let reconstruction = false;

router.get("/", asyncHandler(async (_req, res) => res.json(await etatPlateforme())));
router.get("/index", asyncHandler(async (_req, res) => res.json(await comparerIndex())));
router.post("/relancer", asyncHandler(async (_req, res) => res.json({ relancees: await relancerEchecs() })));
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
    // La reconstruction recopie tout : les anciens échecs n'ont plus d'objet.
    await db.collection("sync").deleteMany({ etat: "echec" });
    res.status(202).json({ operations: await enfilerToutLeGraphe() });
  } finally {
    reconstruction = false;
  }
}));

export default router;
