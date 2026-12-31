// Découvertes calculées dans Neo4j, puis vérifiées et complétées avec MongoDB.
import { ObjectId } from "mongodb";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { lireId } from "../lib/validation.js";
import { lieuxCommuns, lieuxProches, suggestionsParCategorie, visiteursCommuns } from "./graph.js";

async function fiches(ids) {
  const [lieux, categories] = await Promise.all([
    db.collection("lieux").find({ _id: { $in: ids.map(id => new ObjectId(id)) } }).toArray(),
    db.collection("categories").find({}).toArray()
  ]);
  const nomsCategories = new Map(categories.map(c => [String(c._id), c.nom]));
  return new Map(lieux.map(l => [String(l._id), {
    id: String(l._id), nom: l.nom, ville: l.ville,
    categorie: nomsCategories.get(String(l.categorieId)), categorieId: String(l.categorieId), photo: l.photos?.[0]
  }]));
}

async function lieuxVisites(visiteurId) {
  const ids = await db.collection("visites").distinct("lieuId", { visiteurId: new ObjectId(visiteurId) });
  return new Set(ids.map(String));
}

async function exigerVisiteur(id) {
  if (!await db.collection("visiteurs").findOne({ _id: lireId(id, "Visiteur") })) {
    throw new HttpError(404, "Visiteur introuvable.");
  }
}

export async function decouvrir({ visiteurId, visiteurA, visiteurB, lieuId, ville, categorieId }) {
  if (visiteurId) await exigerVisiteur(visiteurId);
  if (lieuId) lireId(lieuId, "Lieu");
  if (categorieId) lireId(categorieId, "Catégorie");
  if (visiteurA || visiteurB) {
    if (!visiteurA || !visiteurB || visiteurA === visiteurB) throw new HttpError(400, "Choisissez deux visiteurs distincts.");
    await exigerVisiteur(visiteurA);
    await exigerVisiteur(visiteurB);
  }
  const villeVoulue = String(ville ?? "").trim().toLowerCase();
  const garder = lieu => (!villeVoulue || lieu.ville.toLowerCase() === villeVoulue) &&
    (!categorieId || lieu.categorieId === categorieId);
  const resultat = {};
  const visites = visiteurId ? await lieuxVisites(visiteurId) : new Set();

  if (visiteurId) {
    const lignes = await suggestionsParCategorie(visiteurId);
    const lieux = await fiches(lignes.flatMap(x => [x.id, ...x.raisons]));
    resultat.suggestions = lignes
      .filter(x => lieux.has(x.id) && !visites.has(x.id) && garder(lieux.get(x.id)))
      .map(x => ({
        ...lieux.get(x.id),
        lieuxApprecies: x.lieuxApprecies,
        parceQue: x.raisons.map(id => lieux.get(id)?.nom).filter(Boolean)
      }))
      .sort((a, b) => b.lieuxApprecies - a.lieuxApprecies || a.nom.localeCompare(b.nom));
    resultat.visiteursCommuns = await visiteursCommuns(visiteurId);
  }
  if (lieuId) {
    const lignes = await lieuxProches(lieuId);
    const lieux = await fiches(lignes.map(x => x.id));
    resultat.lieuxProches = lignes
      .filter(x => lieux.has(x.id) && garder(lieux.get(x.id)))
      .map(x => ({ ...lieux.get(x.id), distance: x.distance, dejaVisite: visites.has(x.id) }));
  }
  if (visiteurA && visiteurB) {
    const lieux = await fiches((await lieuxCommuns(visiteurA, visiteurB)).map(x => x.id));
    resultat.historiquesCommuns = [...lieux.values()].sort((a, b) => a.nom.localeCompare(b.nom));
  }
  return resultat;
}
