import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { connecter, exigerConnexion, inscrire, supprimerCompte } from "../lib/auth.js";

const router = Router();

router.post("/login", asyncHandler(async (req, res) => {
  res.json(await connecter(req.body?.email, req.body?.password, req.ip));
}));

router.post("/register", asyncHandler(async (req, res) => {
  res.status(201).json(await inscrire(req.body, req.ip));
}));

router.delete("/compte", exigerConnexion, asyncHandler(async (req, res) => {
  await supprimerCompte(req.utilisateur);
  res.status(204).end();
}));

export default router;
