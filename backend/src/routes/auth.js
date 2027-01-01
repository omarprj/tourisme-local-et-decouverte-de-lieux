import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { fermerSession, ouvrirSession, renouveler } from "../lib/auth.js";
import { connecter } from "../services/compteService.js";

const router = Router();

router.post("/login", asyncHandler(async (req, res) => {
  res.json(await ouvrirSession(res, await connecter(req.body, req.ip)));
}));
router.post("/renouveler", asyncHandler(async (req, res) => res.json(await renouveler(req, res))));
router.post("/deconnexion", asyncHandler(async (req, res) => {
  await fermerSession(req, res);
  res.status(204).end();
}));

export default router;
