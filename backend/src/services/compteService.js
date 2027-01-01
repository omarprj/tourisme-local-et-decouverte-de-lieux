// Authentification simple : un seul compte, celui de l'administrateur.
import { config } from "../config.js";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { hacher, verifier } from "../lib/motDePasse.js";

const utilisateurs = () => db.collection("utilisateurs");

// Premier démarrage : le compte défini par l'environnement est créé dans la base.
export async function assurerAdministrateur() {
  const { email, motDePasse } = config.admin;
  if (await utilisateurs().findOne({ role: "admin" })) return;
  await utilisateurs().updateOne({ email }, {
    $setOnInsert: { nom: "Administrateur", dateCreation: new Date() },
    $set: { role: "admin", motDePasse: await hacher(motDePasse) }
  }, { upsert: true });
}

// Cinq échecs bloquent le couple adresse IP + e-mail pendant cinq minutes.
const echecs = new Map();

export async function connecter(donnees = {}, adresse = "") {
  const email = String(donnees.email ?? "").trim().toLowerCase().slice(0, 200);
  const cle = `${adresse}|${email}`;
  const suivi = echecs.get(cle);
  if (suivi && suivi.fin < Date.now()) echecs.delete(cle);
  else if (suivi?.total >= 5) throw new HttpError(429, "Trop de tentatives. Réessayez dans quelques minutes.");
  const compte = await utilisateurs().findOne({ email });
  const juste = await verifier(String(donnees.password ?? "").slice(0, 200), compte?.motDePasse);
  if (!juste || compte.role !== "admin") {
    if (echecs.size > 1000) echecs.clear();
    echecs.set(cle, { total: (echecs.get(cle)?.total ?? 0) + 1, fin: Date.now() + 5 * 60e3 });
    throw new HttpError(401, "Identifiants incorrects.");
  }
  echecs.delete(cle);
  return compte;
}
