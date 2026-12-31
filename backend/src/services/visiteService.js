import { db, transaction, verrouiller } from "../db.js";
import { HttpError } from "../errors.js";
import { viderCache } from "../lib/cache.js";
import { lireDateVisite, lireId, lireNote } from "../lib/validation.js";
import { enfiler, operationVisite } from "./syncQueue.js";

export function listerVisites(visiteurId) {
  const filtre = visiteurId ? { visiteurId: lireId(visiteurId, "Visiteur") } : {};
  const curseur = db.collection("visites").find(filtre).sort({ date: -1, _id: -1 });
  return (visiteurId ? curseur : curseur.limit(200)).toArray();
}

// apres(session, visite) : écriture supplémentaire dans la même transaction (l'avis du visiteur).
export async function creerVisite(donnees = {}, apres = null) {
  const visite = {
    visiteurId: lireId(donnees.visiteurId, "Visiteur"),
    lieuId: lireId(donnees.lieuId, "Lieu"),
    date: lireDateVisite(donnees.date),
    note: lireNote(donnees.note)
  };
  const creee = await transaction(async session => {
    if (!await verrouiller("visiteurs", visite.visiteurId, session) || !await verrouiller("lieux", visite.lieuId, session)) {
      throw new HttpError(404, "Le visiteur ou le lieu indiqué n'existe pas.");
    }
    const document = { ...visite };
    await db.collection("visites").insertOne(document, { session });
    await enfiler(session, operationVisite(visite.visiteurId, visite.lieuId));
    if (apres) await apres(session, document);
    return document;
  });
  viderCache();
  return creee;
}

export async function modifierVisite(id, donnees = {}, proprietaire = null) {
  const _id = lireId(id, "Visite");
  const champs = Object.keys(donnees);
  if (!champs.length || champs.some(champ => champ !== "date" && champ !== "note")) {
    throw new HttpError(400, "Seules la date et la note d'une visite sont modifiables.");
  }
  const modification = {};
  if ("date" in donnees) modification.date = lireDateVisite(donnees.date);
  if ("note" in donnees) modification.note = lireNote(donnees.note);
  const modifiee = await transaction(async session => {
    const existante = await db.collection("visites").findOne({ _id, ...(proprietaire && { visiteurId: proprietaire }) }, { session });
    if (!existante) throw new HttpError(404, "Visite introuvable.");
    // visiteurId (clé de shard) dans le filtre : la mise à jour vise un seul shard.
    await db.collection("visites").updateOne(
      { _id, visiteurId: existante.visiteurId }, { $set: modification }, { session }
    );
    await enfiler(session, operationVisite(existante.visiteurId, existante.lieuId));
    return { ...existante, ...modification };
  });
  viderCache();
  return modifiee;
}

export async function supprimerVisite(id, proprietaire = null) {
  const _id = lireId(id, "Visite");
  await transaction(async session => {
    const visite = await db.collection("visites").findOne({ _id, ...(proprietaire && { visiteurId: proprietaire }) }, { session });
    if (!visite) throw new HttpError(404, "Visite introuvable.");
    await db.collection("visites").deleteOne({ _id, visiteurId: visite.visiteurId }, { session });
    // Un avis suppose une visite : il disparaît avec la dernière.
    const { visiteurId, lieuId } = visite;
    if (!await db.collection("visites").findOne({ visiteurId, lieuId }, { session })) await db.collection("avis").deleteOne({ visiteurId, lieuId }, { session });
    await enfiler(session, operationVisite(visiteurId, lieuId));
  });
  viderCache();
}
