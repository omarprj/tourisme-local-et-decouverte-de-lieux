// Statistiques calculées dans MongoDB.
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { memoriser } from "../lib/cache.js";
import { aujourdhui, lireJour } from "../lib/validation.js";

export function lireFiltres(query) {
  const fin = query.fin || aujourdhui();
  const unAnAvant = new Date(`${fin}T00:00:00.000Z`);
  unAnAvant.setUTCFullYear(unAnAvant.getUTCFullYear() - 1);
  const debut = query.debut || (Number.isNaN(unAnAvant.getTime()) ? "" : unAnAvant.toISOString().slice(0, 10));
  const periode = { debut: lireJour(debut, "Date de début"), fin: lireJour(fin, "Date de fin") };
  if (periode.debut > periode.fin) throw new HttpError(400, "La date de début dépasse la date de fin.");
  return periode;
}

// Visites par mois : limitées à la période. Moyennes : toutes les visites enregistrées.
export const statistiques = filtres => memoriser(`stats:${JSON.stringify(filtres)}`, 15e3, () => calculer(filtres));

async function calculer({ debut, fin }) {
  const visites = db.collection("visites");
  const [visitesParMois, moyennesParLieu] = await Promise.all([
    visites.aggregate([
      { $match: { date: { $gte: debut, $lte: fin } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, mois: "$_id", count: 1 } }
    ]).toArray(),
    visites.aggregate([
      { $group: { _id: "$lieuId", moyenne: { $avg: "$note" }, count: { $sum: 1 } } },
      { $lookup: { from: "lieux", localField: "_id", foreignField: "_id", as: "lieu" } },
      { $unwind: "$lieu" },
      { $sort: { moyenne: -1, count: -1, "lieu.nom": 1 } },
      { $project: { _id: 0, lieuId: "$_id", nom: "$lieu.nom", ville: "$lieu.ville", moyenne: { $round: ["$moyenne", 2] }, count: 1 } }
    ]).toArray()
  ]);
  return { visitesParMois, moyennesParLieu };
}

// Nombre de visites, note moyenne et dernière visite de chaque visiteur.
export const activiteVisiteurs = () => db.collection("visites").aggregate([
  { $group: { _id: "$visiteurId", visites: { $sum: 1 }, moyenne: { $avg: "$note" }, derniere: { $max: "$date" } } },
  { $set: { moyenne: { $round: ["$moyenne", 2] } } }
]).toArray();
