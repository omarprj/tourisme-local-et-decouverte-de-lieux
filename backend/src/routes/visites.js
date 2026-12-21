import { Router } from "express";
import { asyncHandler } from "../errors.js";
import {
  creerVisite,
  listerVisites,
  modifierVisite,
  supprimerVisite
} from "../services/visiteService.js";

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  const visiteurId = req.query.visiteurId;
  if (visiteurId && !visiteurId.trim()) {
    res.json([]);
    return;
  }
  res.json(await listerVisites(visiteurId));
}));

router.post("/", asyncHandler(async (req, res) => {
  res.status(201).json(await creerVisite(req.body));
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  res.json(await modifierVisite(req.params.id, req.body));
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  await supprimerVisite(req.params.id);
  res.status(204).end();
}));

export default router;
