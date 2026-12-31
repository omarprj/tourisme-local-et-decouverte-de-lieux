// Comptes : inscription, connexion, vérification de l'e-mail, mot de passe et suppression.
import { config } from "../config.js";
import { db, transaction } from "../db.js";
import { HttpError } from "../errors.js";
import { fermerSessions } from "../lib/auth.js";
import { journal } from "../lib/journal.js";
import { empreinteJeton, hacher, nouveauJeton, verifier } from "../lib/motDePasse.js";
import { lireEmail, lireMotDePasse, lireTexte } from "../lib/validation.js";
import { envoyer } from "./courrier.js";
import { enfiler } from "./syncQueue.js";

const utilisateurs = () => db.collection("utilisateurs");
const EXISTE = "Un compte existe déjà avec cet e-mail.";
const JETONS = {
  verification: { duree: 24 * 3600e3, page: "verifier" },
  reinitialisation: { duree: 3600e3, page: "reinitialiser" }
};

// Premier démarrage : le compte défini par l'environnement est créé dans la base, puis géré depuis l'interface.
export async function assurerAdministrateur() {
  const { email, motDePasse } = config.admin;
  if (await utilisateurs().findOne({ role: "admin" })) return;
  await utilisateurs().updateOne({ email }, {
    $setOnInsert: { nom: "Administrateur", dateCreation: new Date() },
    $set: { role: "admin", actif: true, emailVerifie: true, motDePasse: await hacher(motDePasse), motDePasseInitial: config.motDePasseInitialFaible }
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
  if (!await verifier(String(donnees.password ?? "").slice(0, 200), compte?.motDePasse)) {
    if (echecs.size > 1000) echecs.clear();
    echecs.set(cle, { total: (echecs.get(cle)?.total ?? 0) + 1, fin: Date.now() + 5 * 60e3 });
    throw new HttpError(401, "Identifiants incorrects.");
  }
  if (compte.actif === false) throw new HttpError(403, "Ce compte est suspendu. Contactez l'administrateur.");
  echecs.delete(cle);
  await utilisateurs().updateOne({ _id: compte._id }, { $set: { derniereConnexion: new Date() } });
  return compte;
}

// Profil de visiteur relié au compte. Un profil déjà présent avec le même e-mail n'est rattaché
// que si l'adresse est vérifiée : sinon n'importe qui pourrait lire son historique.
export async function assurerProfil(compte) {
  if (compte.role === "admin") return compte;
  if (compte.visiteurId && await db.collection("visiteurs").findOne({ _id: compte.visiteurId }, { projection: { _id: 1 } })) return compte;
  const existant = await db.collection("visiteurs").findOne({ email: compte.email });
  if (existant && !existant.origineCompte && !compte.emailVerifie) return { ...compte, visiteurId: null, profilEnAttente: true };
  const visiteurId = existant?._id ?? await transaction(async session => {
    const document = { nom: compte.nom, email: compte.email, origineCompte: true };
    await db.collection("visiteurs").insertOne(document, { session });
    await enfiler(session, { typeEntite: "Visiteur", entiteId: document._id });
    return document._id;
  });
  await utilisateurs().updateOne({ _id: compte._id }, { $set: { visiteurId } });
  return { ...compte, visiteurId };
}

async function envoyerLien(compte, type) {
  const jeton = nouveauJeton();
  const { duree, page } = JETONS[type];
  await db.collection("jetons").deleteMany({ compteId: compte._id, type });
  await db.collection("jetons").insertOne({ compteId: compte._id, type, email: compte.email, empreinte: empreinteJeton(jeton), expire: new Date(Date.now() + duree) });
  const lien = `${config.urlPublique}/#${page}/${jeton}`;
  await envoyer(type === "verification"
    ? { a: compte.email, sujet: "Confirmez votre adresse e-mail", texte: `Bonjour ${compte.nom},\n\nConfirmez votre adresse avec ce lien, valable 24 heures :\n${lien}\n\nSi vous n'avez pas créé de compte, ignorez ce message.` }
    : { a: compte.email, sujet: "Réinitialisation de votre mot de passe", texte: `Bonjour ${compte.nom},\n\nChoisissez un nouveau mot de passe avec ce lien, valable une heure et une seule fois :\n${lien}\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe reste inchangé.` });
}

async function consommer(jeton, type) {
  const trouve = await db.collection("jetons").findOneAndDelete({ empreinte: empreinteJeton(jeton ?? ""), type, expire: { $gt: new Date() } });
  const compte = trouve && await utilisateurs().findOne({ _id: trouve.compteId, email: trouve.email });
  if (!compte) throw new HttpError(400, "Ce lien est invalide ou a expiré. Demandez-en un nouveau.");
  return compte;
}

// Vingt inscriptions par heure et par adresse IP au maximum.
const inscriptions = new Map();

export async function inscrire(donnees = {}, adresse = "") {
  const nom = lireTexte(donnees.nom, "Nom", { max: 80 });
  const email = lireEmail(donnees.email);
  const motDePasse = lireMotDePasse(donnees.password);
  const suivi = inscriptions.get(adresse);
  const actif = suivi && suivi.fin > Date.now() ? suivi : { total: 0, fin: Date.now() + 3600e3 };
  if (actif.total >= 20) throw new HttpError(429, "Trop d'inscriptions. Réessayez plus tard.");
  if (inscriptions.size > 1000) inscriptions.clear();
  const compte = { nom, email, role: "visiteur", actif: true, emailVerifie: false, motDePasse: await hacher(motDePasse), dateCreation: new Date() };
  try {
    await utilisateurs().insertOne(compte);
  } catch (erreur) {
    if (erreur.code === 11000) throw new HttpError(409, EXISTE);
    throw erreur;
  }
  inscriptions.set(adresse, { ...actif, total: actif.total + 1 });
  await envoyerLien(compte, "verification");
  return assurerProfil(compte);
}

export async function renvoyerVerification(compte) {
  if (compte.emailVerifie) throw new HttpError(409, "Votre adresse est déjà vérifiée.");
  await envoyerLien(compte, "verification");
}

export async function verifierEmail(jeton) {
  const compte = await consommer(jeton, "verification");
  await utilisateurs().updateOne({ _id: compte._id }, { $set: { emailVerifie: true } });
  await assurerProfil({ ...compte, emailVerifie: true });
}

// La réponse est la même que l'adresse existe ou non : elle ne révèle pas les comptes.
// L'envoi se fait après la réponse, pour que sa durée ne les révèle pas non plus.
export function demanderReinitialisation(emailSaisi) {
  const email = lireEmail(emailSaisi);
  setImmediate(async () => {
    try {
      const compte = await utilisateurs().findOne({ email });
      if (compte && compte.actif !== false) await envoyerLien(compte, "reinitialisation");
    } catch (erreur) {
      journal.erreur("Demande de réinitialisation en échec.", { erreur });
    }
  });
}

async function enregistrerMotDePasse(compte, motDePasse, sessionGardee) {
  await utilisateurs().updateOne({ _id: compte._id }, { $set: { motDePasse: await hacher(motDePasse), motDePasseInitial: false } });
  await db.collection("jetons").deleteMany({ compteId: compte._id, type: "reinitialisation" });
  await fermerSessions(compte._id, sessionGardee);
}

export async function reinitialiser({ jeton, password } = {}) {
  const motDePasse = lireMotDePasse(password);
  const compte = await consommer(jeton, "reinitialisation");
  await enregistrerMotDePasse(compte, motDePasse);
  // Le lien a été reçu par e-mail : l'adresse est donc vérifiée.
  await utilisateurs().updateOne({ _id: compte._id }, { $set: { emailVerifie: true } });
}

async function exigerMotDePasse(compteId, motDePasse) {
  const compte = await utilisateurs().findOne({ _id: compteId });
  if (!await verifier(String(motDePasse ?? "").slice(0, 200), compte?.motDePasse)) throw new HttpError(403, "Mot de passe actuel incorrect.");
  return compte;
}

export async function changerMotDePasse(compteId, sessionId, { actuel, nouveau } = {}) {
  const motDePasse = lireMotDePasse(nouveau);
  const compte = await exigerMotDePasse(compteId, actuel);
  if (await verifier(motDePasse, compte.motDePasse)) throw new HttpError(400, "Choisissez un mot de passe différent de l'actuel.");
  await enregistrerMotDePasse(compte, motDePasse, sessionId);
}

export async function modifierProfil(compte, donnees = {}) {
  const champs = {};
  if (donnees.nom !== undefined) champs.nom = lireTexte(donnees.nom, "Nom", { max: 80 });
  if (donnees.email !== undefined && lireEmail(donnees.email) !== compte.email) {
    // Changer d'adresse permet de prendre le contrôle d'un compte : le mot de passe est redemandé.
    await exigerMotDePasse(compte._id, donnees.password);
    champs.email = lireEmail(donnees.email);
    champs.emailVerifie = false;
  }
  if (!Object.keys(champs).length) return compte;
  try {
    await transaction(async session => {
      await utilisateurs().updateOne({ _id: compte._id }, { $set: champs }, { session });
      if (compte.visiteurId) {
        const { emailVerifie, ...profil } = champs;
        await db.collection("visiteurs").updateOne({ _id: compte.visiteurId }, { $set: profil }, { session });
        await enfiler(session, { typeEntite: "Visiteur", entiteId: compte.visiteurId });
      }
    });
  } catch (erreur) {
    if (erreur.code === 11000) throw new HttpError(409, EXISTE);
    throw erreur;
  }
  const modifie = { ...compte, ...champs };
  if (champs.email) await envoyerLien(modifie, "verification");
  return modifie;
}

async function garderUnAdministrateur(compteId, session) {
  // Le marqueur partagé met en conflit deux retraits simultanés d'administrateurs.
  await db.collection("meta").updateOne({ _id: "administrateurs" }, { $inc: { version: 1 } }, { upsert: true, session });
  if (!await utilisateurs().findOne({ role: "admin", actif: { $ne: false }, _id: { $ne: compteId } }, { session })) {
    throw new HttpError(409, "Il doit rester au moins un administrateur actif.");
  }
}

export async function modifierCompte(cible, champs) {
  await transaction(async session => {
    if (cible.role === "admin" && (champs.role === "visiteur" || champs.actif === false)) await garderUnAdministrateur(cible._id, session);
    await utilisateurs().updateOne({ _id: cible._id }, { $set: champs }, { session });
  });
  if (champs.actif === false || champs.role) await fermerSessions(cible._id);
  return assurerProfil({ ...cible, ...champs });
}

// Efface le compte et ses données personnelles. Un profil créé auparavant par l'administrateur est conservé.
export async function supprimerCompte(compte) {
  await transaction(async session => {
    if (compte.role === "admin") await garderUnAdministrateur(compte._id, session);
    await utilisateurs().deleteOne({ _id: compte._id }, { session });
    const { visiteurId } = compte;
    const profil = visiteurId && await db.collection("visiteurs").findOne({ _id: visiteurId }, { session });
    if (profil?.origineCompte) {
      for (const nom of ["visites", "avis", "favoris"]) await db.collection(nom).deleteMany({ visiteurId }, { session });
      await db.collection("visiteurs").deleteOne({ _id: visiteurId }, { session });
      await enfiler(session, { typeEntite: "Visiteur", entiteId: visiteurId, operation: "delete" });
    }
    await db.collection("signalements").updateMany({ compteId: compte._id }, { $set: { compteId: null } }, { session });
    for (const nom of ["sessions", "jetons", "notifications"]) await db.collection(nom).deleteMany({ compteId: compte._id }, { session });
  });
}
