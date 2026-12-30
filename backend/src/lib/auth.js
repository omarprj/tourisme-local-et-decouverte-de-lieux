// Compte d'administration (variables d'environnement) et comptes membres (collection `utilisateurs`).
// Jeton signé valable 8 heures.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { lireEmail, lireTexte } from "./validation.js";

const deriver = promisify(scrypt);
const emailAdmin = () => (process.env.APP_ADMIN_EMAIL || "admin@tourisme.local").toLowerCase();

const secret = process.env.APP_SECRET || randomBytes(32).toString("hex");
const signer = charge => createHmac("sha256", secret).update(charge).digest("base64url");

function egal(a, b) {
  return timingSafeEqual(Buffer.from(signer(a)), Buffer.from(signer(b)));
}

// Le mot de passe n'est jamais stocké : seulement son empreinte scrypt avec un sel unique.
async function hacher(motDePasse) {
  const sel = randomBytes(16);
  return `${sel.toString("hex")}:${(await deriver(motDePasse, sel, 64)).toString("hex")}`;
}

async function verifier(motDePasse, empreinte) {
  const [sel, attendu] = empreinte.split(":").map(x => Buffer.from(x, "hex"));
  return timingSafeEqual(await deriver(motDePasse, sel, 64), attendu);
}

// Comparée quand l'e-mail est inconnu, pour que la réponse prenne le même temps.
const empreinteFictive = await hacher(randomBytes(16).toString("hex"));

function ouvrirSession({ nom, email, role }) {
  const utilisateur = { nom, email, role };
  const charge = Buffer.from(JSON.stringify({ ...utilisateur, exp: Date.now() + 8 * 3600e3 })).toString("base64url");
  return { token: `${charge}.${signer(charge)}`, utilisateur };
}

// Cinq échecs bloquent le couple adresse IP + e-mail pendant cinq minutes.
const echecs = new Map();

export async function connecter(emailSaisi, motDePasseSaisi, adresse = "") {
  const email = String(emailSaisi ?? "").trim().toLowerCase();
  const motDePasse = String(motDePasseSaisi ?? "").slice(0, 200);
  const cle = `${adresse}|${email}`;
  const suivi = echecs.get(cle);
  if (suivi && suivi.fin < Date.now()) echecs.delete(cle);
  else if (suivi?.total >= 5) throw new HttpError(429, "Trop de tentatives. Réessayez dans quelques minutes.");
  let compte = null;
  if (egal(email, emailAdmin())) {
    if (egal(motDePasse, process.env.APP_ADMIN_PASSWORD || "admin123")) compte = { nom: "Administrateur", email, role: "admin" };
  } else {
    const membre = await db.collection("utilisateurs").findOne({ email });
    if (await verifier(motDePasse, membre?.motDePasse ?? empreinteFictive) && membre) compte = membre;
  }
  if (!compte) {
    if (echecs.size > 1000) echecs.clear();
    echecs.set(cle, { total: (echecs.get(cle)?.total ?? 0) + 1, fin: Date.now() + 5 * 60e3 });
    throw new HttpError(401, "Identifiants incorrects.");
  }
  echecs.delete(cle);
  return ouvrirSession(compte);
}

// Vingt inscriptions par heure et par adresse IP au maximum.
const inscriptions = new Map();

export async function inscrire(donnees = {}, adresse = "") {
  const nom = lireTexte(donnees.nom, "Nom", { max: 80 });
  const email = lireEmail(donnees.email);
  const motDePasse = donnees.password;
  if (typeof motDePasse !== "string" || motDePasse.length < 8 || motDePasse.length > 200) {
    throw new HttpError(400, "Le mot de passe doit contenir au moins 8 caractères.");
  }
  if (email === emailAdmin()) throw new HttpError(409, "Un compte existe déjà avec cet e-mail.");
  const suivi = inscriptions.get(adresse);
  const actif = suivi && suivi.fin > Date.now() ? suivi : { total: 0, fin: Date.now() + 3600e3 };
  if (actif.total >= 20) throw new HttpError(429, "Trop d'inscriptions. Réessayez plus tard.");
  if (inscriptions.size > 1000) inscriptions.clear();
  const compte = { nom, email, role: "membre", motDePasse: await hacher(motDePasse), dateCreation: new Date() };
  try {
    await db.collection("utilisateurs").insertOne(compte);
  } catch (erreur) {
    if (erreur.code === 11000) throw new HttpError(409, "Un compte existe déjà avec cet e-mail.");
    throw erreur;
  }
  inscriptions.set(adresse, { ...actif, total: actif.total + 1 });
  return ouvrirSession(compte);
}

export async function supprimerCompte({ email, role }) {
  if (role !== "membre") throw new HttpError(403, "Le compte d'administration ne peut pas être supprimé.");
  await db.collection("utilisateurs").deleteOne({ email });
}

// Un membre consulte, ajoute et modifie ; seul l'administrateur supprime ou reconstruit le graphe.
export function limiterMembres(req, _res, next) {
  const reserve = req.method === "DELETE" || req.path === "/supervision/reconstruire";
  next(reserve && req.utilisateur.role !== "admin" ? new HttpError(403, "Action réservée à l'administrateur.") : undefined);
}

export function exigerConnexion(req, _res, next) {
  const [charge, signature] = String(req.headers.authorization ?? "").replace(/^Bearer /, "").split(".");
  if (charge && signature && egal(signature, signer(charge))) {
    const session = JSON.parse(Buffer.from(charge, "base64url"));
    if (session.exp > Date.now()) {
      req.utilisateur = session;
      return next();
    }
  }
  next(new HttpError(401, "Connexion requise."));
}
