import { nomPublic } from "./avisService.js";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { memoriser } from "../lib/cache.js";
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
export const statistiques = filtres => memoriser(`stats:${JSON.stringify(filtres)}`, 15e3, () => calculerStatistiques(filtres));
export const synthese = filtres => memoriser(`synthese:${JSON.stringify(filtres)}`, 15e3, () => calculerSynthese(filtres));

async function calculerStatistiques({ debut, fin, lieu }) {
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

// Vue d'ensemble de la période : indicateurs comparés à la période précédente et répartitions.
async function calculerSynthese({ debut, fin, lieu }) {
  const filtre = await filtreVisites(lieu);
  const visites = db.collection("visites");
  const duree = fin - debut + 86400000;
  const precedente = { $gte: new Date(debut - duree), $lt: debut };
  const indicateurs = async date => {
    const [r] = await visites.aggregate([
      { $match: { ...filtre, date } },
      { $group: { _id: null, visites: { $sum: 1 }, moyenne: { $avg: "$note" }, visiteurs: { $addToSet: "$visiteurId" }, lieux: { $addToSet: "$lieuId" } } },
      { $project: { _id: 0, visites: 1, moyenne: { $round: ["$moyenne", 2] }, visiteurs: { $size: "$visiteurs" }, lieux: { $size: "$lieux" } } }
    ]).toArray();
    return r ?? { visites: 0, moyenne: null, visiteurs: 0, lieux: 0 };
  };
  const periode = { ...filtre, date: { $gte: debut, $lte: fin } };
  const [actuel, avant, parLieu, notes, lieux, categories] = await Promise.all([
    indicateurs(periode.date),
    indicateurs(precedente),
    visites.aggregate([{ $match: periode }, { $group: { _id: "$lieuId", visites: { $sum: 1 }, somme: { $sum: "$note" } } }]).toArray(),
    visites.aggregate([{ $match: periode }, { $group: { _id: "$note", visites: { $sum: 1 } } }]).toArray(),
    db.collection("lieux").find({}, { projection: { nom: 1, ville: 1, categorieId: 1 } }).toArray(),
    db.collection("categories").find({}, { projection: { nom: 1 } }).toArray()
  ]);
  const lieuParId = new Map(lieux.map(l => [String(l._id), l]));
  const nomCategorie = new Map(categories.map(c => [String(c._id), c.nom]));
  const regrouper = cle => {
    const groupes = new Map();
    for (const x of parLieu) {
      const l = lieuParId.get(String(x._id));
      if (!l) continue;
      const nom = cle(l);
      const g = groupes.get(nom) ?? { nom, visites: 0, somme: 0 };
      g.visites += x.visites;
      g.somme += x.somme;
      groupes.set(nom, g);
    }
    return [...groupes.values()].map(({ somme, ...g }) => ({ ...g, moyenne: Math.round(somme / g.visites * 100) / 100 }))
      .sort((a, b) => b.visites - a.visites || a.nom.localeCompare(b.nom));
  };
  return {
    actuel,
    precedent: avant,
    parCategorie: regrouper(l => nomCategorie.get(String(l.categorieId)) ?? "Sans catégorie"),
    parVille: regrouper(l => l.ville),
    parNote: [5, 4, 3, 2, 1].map(note => ({ note, visites: notes.find(n => n._id === note)?.visites ?? 0 })),
    lieuxFrequentes: parLieu.filter(x => lieuParId.has(String(x._id))).sort((a, b) => b.visites - a.visites).slice(0, 8).map(x => {
      const l = lieuParId.get(String(x._id));
      return { id: x._id, nom: l.nom, ville: l.ville, categorie: nomCategorie.get(String(l.categorieId)), visites: x.visites, moyenne: Math.round(x.somme / x.visites * 100) / 100 };
    })
  };
}

// Statistiques d'un lieu, toutes périodes confondues.
export async function ficheLieu(id, admin = false) {
  const lieuId = lireId(id, "Lieu");
  const lieu = await db.collection("lieux").findOne({ _id: lieuId }, { projection: { verrou: 0 } });
  if (!lieu) throw new HttpError(404, "Lieu introuvable.");
  const visites = db.collection("visites");
  const [notes, recentes] = await Promise.all([
    visites.aggregate([{ $match: { lieuId } }, { $group: { _id: "$note", visites: { $sum: 1 } } }]).toArray(),
    visites.find({ lieuId }).sort({ date: -1, _id: -1 }).limit(6).toArray()
  ]);
  const noms = new Map((await db.collection("visiteurs").find({ _id: { $in: recentes.map(v => v.visiteurId) } }).toArray()).map(v => [String(v._id), v.nom]));
  const total = notes.reduce((s, n) => s + n.visites, 0);
  return {
    lieu,
    visites: total,
    moyenne: total ? Math.round(notes.reduce((s, n) => s + n._id * n.visites, 0) / total * 100) / 100 : null,
    parNote: [5, 4, 3, 2, 1].map(note => ({ note, visites: notes.find(n => n._id === note)?.visites ?? 0 })),
    recentes: recentes.map(v => ({ id: v._id, visiteur: admin ? noms.get(String(v.visiteurId)) : nomPublic(noms.get(String(v.visiteurId))), date: v.date, note: v.note }))
  };
}

// Nombre de visites, note moyenne et dernière visite de chaque visiteur.
export const activiteVisiteurs = () => db.collection("visites").aggregate([
  { $group: { _id: "$visiteurId", visites: { $sum: 1 }, moyenne: { $avg: "$note" }, derniere: { $max: "$date" } } },
  { $set: { moyenne: { $round: ["$moyenne", 2] } } }
]).toArray();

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
