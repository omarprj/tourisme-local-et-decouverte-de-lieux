// Sessions : jeton d'accès JWT de 15 minutes et jeton de renouvellement dans un cookie HttpOnly.
// La session est relue en base à chaque requête : une révocation prend effet immédiatement.
import jwt from "jsonwebtoken";
import { ObjectId } from "mongodb";
import { config } from "../config.js";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { empreinteJeton, nouveauJeton } from "./motDePasse.js";

// Seul l'administrateur ouvre l'interface de gestion. Un visiteur est une fiche métier, pas un compte.
const autorise = compte => Boolean(compte) && compte.role === "admin";
const DUREE_ACCES = 15 * 60;
const DUREE_SESSION = 7 * 86400e3;
// Deux onglets peuvent renouveler en même temps : l'ancien jeton reste accepté pendant ce délai.
const TOLERANCE = 30e3;
const OPTIONS = { issuer: "tourisme-local", audience: "tourisme-local-web" };
export const COOKIE = "tourisme_session";
const optionsCookie = { httpOnly: true, sameSite: "strict", secure: config.cookieSecurise, path: "/api/auth" };

const sessions = () => db.collection("sessions");

export const profilPublic = compte => ({
  id: String(compte._id), nom: compte.nom, email: compte.email, role: compte.role
});

const signer = (compte, sessionId) => jwt.sign({ role: compte.role, sid: String(sessionId) }, config.secret,
  { ...OPTIONS, algorithm: "HS256", subject: String(compte._id), expiresIn: DUREE_ACCES });

export function lireJeton(jeton) {
  // L'algorithme est imposé : un jeton « alg: none » ou signé autrement est refusé.
  return jwt.verify(jeton, config.secret, { ...OPTIONS, algorithms: ["HS256"] });
}

export async function ouvrirSession(res, compte) {
  const jeton = nouveauJeton();
  const maintenant = new Date();
  const { insertedId } = await sessions().insertOne({
    compteId: compte._id, empreinte: empreinteJeton(jeton), creation: maintenant, expire: new Date(+maintenant + DUREE_SESSION)
  });
  res.cookie(COOKIE, jeton, { ...optionsCookie, maxAge: DUREE_SESSION });
  return { token: signer(compte, insertedId), utilisateur: profilPublic(compte) };
}

export async function renouveler(req, res) {
  const jeton = req.cookies?.[COOKIE];
  const refuser = () => {
    res.clearCookie(COOKIE, optionsCookie);
    throw new HttpError(401, "Session expirée. Reconnectez-vous.");
  };
  if (typeof jeton !== "string") return refuser();
  const empreinte = empreinteJeton(jeton);
  const maintenant = new Date();
  const suivant = nouveauJeton();
  let session = await sessions().findOneAndUpdate(
    { empreinte, expire: { $gt: maintenant } },
    { $set: { empreinte: empreinteJeton(suivant), precedente: empreinte, rotation: maintenant, expire: new Date(+maintenant + DUREE_SESSION) } }
  );
  if (session) res.cookie(COOKIE, suivant, { ...optionsCookie, maxAge: DUREE_SESSION });
  else {
    session = await sessions().findOne({ precedente: empreinte, expire: { $gt: maintenant } });
    if (!session) return refuser();
    if (maintenant - session.rotation > TOLERANCE) {
      // Un ancien jeton qui ressert signale un vol probable : la session entière est fermée.
      await sessions().deleteOne({ _id: session._id });
      return refuser();
    }
  }
  const compte = await db.collection("utilisateurs").findOne({ _id: session.compteId });
  if (!autorise(compte)) return refuser();
  return { token: signer(compte, session._id), utilisateur: profilPublic(compte) };
}

export async function fermerSession(req, res) {
  const jeton = req.cookies?.[COOKIE];
  if (typeof jeton === "string") {
    const empreinte = empreinteJeton(jeton);
    await sessions().deleteOne({ $or: [{ empreinte }, { precedente: empreinte }] });
  }
  res.clearCookie(COOKIE, optionsCookie);
}


export async function exigerConnexion(req, _res, next) {
  try {
    const { sub, sid } = lireJeton(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const [compte, session] = await Promise.all([
      db.collection("utilisateurs").findOne({ _id: new ObjectId(sub) }, { projection: { motDePasse: 0 } }),
      sessions().findOne({ _id: new ObjectId(sid), expire: { $gt: new Date() } }, { projection: { _id: 1 } })
    ]);
    if (!autorise(compte) || !session) throw new HttpError(401, "Connexion requise.");
    req.compte = compte;
    req.sessionId = session._id;
    next();
  } catch (erreur) {
    next(erreur instanceof HttpError || erreur.name?.startsWith("Mongo") ? erreur : new HttpError(401, "Connexion requise."));
  }
}

