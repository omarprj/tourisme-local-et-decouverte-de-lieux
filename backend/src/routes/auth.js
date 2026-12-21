import { Router } from "express";
import { asyncHandler, HttpError } from "../errors.js";

const router = Router();

router.post("/login", asyncHandler(async (req, res) => {
  const utilisateur = String(req.body?.email ?? "");
  const motDePasse = String(req.body?.password ?? "");
  const emailAttendu = process.env.APP_ADMIN_EMAIL ?? "admin@tourisme.local";
  const motDePasseAttendu = process.env.APP_ADMIN_PASSWORD ?? "admin123";
  if (utilisateur !== emailAttendu || motDePasse !== motDePasseAttendu) {
    throw new HttpError(401, "Identifiants incorrects.");
  }
  res.json({ authenticated: true, email: utilisateur });
}));

export default router;
