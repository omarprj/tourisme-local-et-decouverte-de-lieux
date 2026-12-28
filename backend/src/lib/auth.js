// Authentification simple : un compte d'administration, jeton signé valable 8 heures.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpError } from "../errors.js";

const secret = process.env.APP_SECRET || randomBytes(32).toString("hex");
const signer = charge => createHmac("sha256", secret).update(charge).digest("base64url");

function egal(a, b) {
  return timingSafeEqual(Buffer.from(signer(a)), Buffer.from(signer(b)));
}

// Cinq échecs bloquent le couple adresse IP + e-mail pendant cinq minutes.
const echecs = new Map();

export function connecter(email, motDePasse, adresse = "") {
  const cle = `${adresse}|${String(email).toLowerCase()}`;
  const suivi = echecs.get(cle);
  if (suivi && suivi.fin < Date.now()) echecs.delete(cle);
  else if (suivi?.total >= 5) throw new HttpError(429, "Trop de tentatives. Réessayez dans quelques minutes.");
  const emailOk = egal(String(email ?? ""), process.env.APP_ADMIN_EMAIL || "admin@tourisme.local");
  const motOk = egal(String(motDePasse ?? ""), process.env.APP_ADMIN_PASSWORD || "admin123");
  if (!emailOk || !motOk) {
    if (echecs.size > 1000) echecs.clear();
    echecs.set(cle, { total: (echecs.get(cle)?.total ?? 0) + 1, fin: Date.now() + 5 * 60e3 });
    throw new HttpError(401, "Identifiants incorrects.");
  }
  echecs.delete(cle);
  const charge = Buffer.from(JSON.stringify({ email, exp: Date.now() + 8 * 3600e3 })).toString("base64url");
  return `${charge}.${signer(charge)}`;
}

export function exigerConnexion(req, _res, next) {
  const [charge, signature] = String(req.headers.authorization ?? "").replace(/^Bearer /, "").split(".");
  if (charge && signature && egal(signature, signer(charge)) &&
      JSON.parse(Buffer.from(charge, "base64url")).exp > Date.now()) {
    return next();
  }
  next(new HttpError(401, "Connexion requise."));
}
