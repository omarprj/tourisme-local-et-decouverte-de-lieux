// Modération des avis, réservée à l'administrateur.
import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { lireBooleen } from "../lib/validation.js";
import { listerAvis, modererAvis } from "../services/avisService.js";

const router = Router();
router.get("/", asyncHandler(async (req, res) => res.json(await listerAvis({ compte: req.compte, admin: true }, req.query))));
router.patch("/:id", asyncHandler(async (req, res) => {
  await modererAvis(req.params.id, lireBooleen(req.body?.masque, "Masqué"));
  res.status(204).end();
}));
export default router;
