import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { aujourdhui, echapperRegex, lireId, lireJour } from "../lib/validation.js";

export function lireFiltres(query) {
  const fin = query.fin || aujourdhui();
  const unAnAvant = new Date(`${fin}T00:00:00.000Z`);
  unAnAvant.setUTCFullYear(unAnAvant.getUTCFullYear() - 1);
  const debut = query.debut || (Number.isNaN(unAnAvant.getTime()) ? "" : unAnAvant.toISOString().slice(0, 10));
  const periode = { debut: lireJour(debut, "Date de début"), fin: lireJour(fin, "Date de fin") };
  if (periode.debut > periode.fin) throw new HttpError(400, "La date de début dépasse la date de fin.");
  const lieu = {};
  if (query.ville) lieu.ville = { $regex: `^${echapperRegex(String(query.ville).trim())}$`, $options: "i" };
  if (query.categorieId) lieu.categorieId = lireId(query.categorieId, "Catégorie");
  return { ...periode, lieu };
}

async function filtreVisites(lieu) {
  if (!Object.keys(lieu).length) return {};
  const lieux = await db.collection("lieux").find(lieu, { projection: { _id: 1 } }).toArray();
  return { lieuId: { $in: lieux.map(item => item._id) } };
}

// Visites par mois : limitées à la période. Moyennes : toutes les visites enregistrées.
export async function statistiques({ debut, fin, lieu }) {
  const filtre = await filtreVisites(lieu);
  const visites = db.collection("visites");
  const [visitesParMois, moyennesParLieu, totaux] = await Promise.all([
    visites.aggregate([
      { $match: { ...filtre, date: { $gte: debut, $lte: fin } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, mois: "$_id", count: 1 } }
    ]).toArray(),
    visites.aggregate([
      { $match: filtre },
      { $group: { _id: "$lieuId", moyenne: { $avg: "$note" }, count: { $sum: 1 } } },
      { $lookup: { from: "lieux", localField: "_id", foreignField: "_id", as: "lieu" } },
      { $unwind: "$lieu" },
      { $sort: { moyenne: -1, count: -1, "lieu.nom": 1 } },
      { $project: { _id: 0, lieuId: "$_id", nom: "$lieu.nom", ville: "$lieu.ville", moyenne: { $round: ["$moyenne", 2] }, count: 1 } }
    ]).toArray(),
    Promise.all(["visiteurs", "lieux", "categories", "visites"].map(async nom => [nom, await db.collection(nom).countDocuments()]))
  ]);
  return { visitesParMois, moyennesParLieu, totaux: Object.fromEntries(totaux) };
}

const cellule = valeur => {
  const texte = String(valeur ?? "");
  // Neutralise les formules à l'ouverture dans un tableur.
  return `"${(/^[=+\-@]/.test(texte) ? `'${texte}` : texte).replace(/"/g, '""')}"`;
};
export const csv = lignes => `\uFEFF${lignes.map(ligne => ligne.map(cellule).join(";")).join("\r\n")}`;

export async function exporterVisites({ debut, fin, lieu }) {
  const lignes = await db.collection("visites").aggregate([
    { $match: { ...await filtreVisites(lieu), date: { $gte: debut, $lte: fin } } },
    { $sort: { date: -1, _id: -1 } },
    { $lookup: { from: "visiteurs", localField: "visiteurId", foreignField: "_id", as: "v" } },
    { $lookup: { from: "lieux", localField: "lieuId", foreignField: "_id", as: "l" } },
    { $unwind: "$v" }, { $unwind: "$l" },
    { $lookup: { from: "categories", localField: "l.categorieId", foreignField: "_id", as: "c" } }
  ]).toArray();
  return csv([
    ["visiteur", "email", "lieu", "ville", "categorie", "date", "note"],
    ...lignes.map(x => [x.v.nom, x.v.email, x.l.nom, x.l.ville, x.c[0]?.nom, x.date.toISOString().slice(0, 10), x.note])
  ]);
}
