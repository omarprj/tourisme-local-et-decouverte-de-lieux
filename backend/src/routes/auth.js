import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { exigerConnexion, fermerSession, ouvrirSession, renouveler } from "../lib/auth.js";
import { connecter, demanderReinitialisation, inscrire, reinitialiser, renvoyerVerification, supprimerCompte, verifierEmail } from "../services/compteService.js";

const router = Router();

router.post("/login", asyncHandler(async (req, res) => {
  res.json(await ouvrirSession(res, await connecter(req.body, req.ip)));
}));
router.post("/register", asyncHandler(async (req, res) => {
  res.status(201).json(await ouvrirSession(res, await inscrire(req.body, req.ip)));
}));
router.post("/renouveler", asyncHandler(async (req, res) => res.json(await renouveler(req, res))));
router.post("/deconnexion", asyncHandler(async (req, res) => {
  await fermerSession(req, res);
  res.status(204).end();
}));
router.post("/mot-de-passe-oublie", asyncHandler(async (req, res) => {
  await demanderReinitialisation(req.body?.email);
  res.status(202).json({ message: "Si un compte existe avec cette adresse, un lien vient d'être envoyé." });
}));
router.post("/reinitialiser", asyncHandler(async (req, res) => {
  await reinitialiser(req.body);
  res.status(204).end();
}));
router.post("/verifier-email", asyncHandler(async (req, res) => {
  await verifierEmail(req.body?.jeton);
  res.status(204).end();
}));
router.post("/renvoyer-verification", exigerConnexion, asyncHandler(async (req, res) => {
  await renvoyerVerification(req.compte);
  res.status(202).end();
}));
router.delete("/compte", exigerConnexion, asyncHandler(async (req, res) => {
  await supprimerCompte(req.compte);
  await fermerSession(req, res);
  res.status(204).end();
}));

export default router;
