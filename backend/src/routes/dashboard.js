import { Router } from "express";
import { ObjectId } from "mongodb";
import { db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import {
  lireStatutSync,
  lieuCategoriesAppreciees,
  lieuxProches,
  visiteursCommun,
  comparerHistoriques
} from "../services/outboxWorker.js";

const router = Router();
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.get("/", asyncHandler(async (req, res) => {
  const debut = req.query.debut ? new Date(req.query.debut) : new Date(new Date().getFullYear(), 0, 1);
  const fin = req.query.fin ? new Date(`${req.query.fin}T23:59:59.999Z`) : new Date();
  const ville = String(req.query.ville ?? "").trim();
  const categorieId = req.query.categorieId;
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || debut > fin) {
    throw new HttpError(400, "Période invalide.");
  }

  const filtreLieux = {};
  if (ville) filtreLieux.ville = { $regex: escapeRegex(ville), $options: "i" };
  if (categorieId) {
    if (!ObjectId.isValid(categorieId)) throw new HttpError(400, "Catégorie invalide.");
    filtreLieux.categorieId = new ObjectId(categorieId);
  }
  const lieuxFiltres = filtreLieux.ville || filtreLieux.categorieId
    ? await db.collection("lieux").find(filtreLieux, { projection: { _id: 1 } }).toArray()
    : null;
  const visiteFiltre = { date: { $gte: debut, $lte: fin } };
  if (lieuxFiltres) visiteFiltre.lieuId = { $in: lieuxFiltres.map(item => item._id) };

  const visitesParMois = await db.collection("visites").aggregate([
    { $match: visiteFiltre },
    { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date" } }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]).toArray();

  const moyennes = await db.collection("visites").aggregate([
    { $match: visiteFiltre },
    { $group: { _id: "$lieuId", moyenne: { $avg: "$note" }, count: { $sum: 1 } } }
  ]).toArray();
  const lieuxIds = moyennes.map(row => row._id);
  const lieux = await db.collection("lieux").find({ _id: { $in: lieuxIds } }).toArray();
  const moyennesParLieu = moyennes.map(row => {
    const lieu = lieux.find(item => item._id.equals(row._id));
    return { lieuId: row._id.toString(), nom: lieu?.nom ?? "Lieu supprimé", ville: lieu?.ville ?? "", moyenne: Number(row.moyenne.toFixed(2)), count: row.count };
  });

  res.json({
    visitesParMois: visitesParMois.map(row => ({ mois: row._id, count: row.count })),
    moyennesParLieu,
    filtres: { debut, fin, ville, categorieId: categorieId ?? "" }
  });
}));

router.get("/export-visites.csv", asyncHandler(async (req, res) => {
  const debut = req.query.debut ? new Date(req.query.debut) : new Date(0);
  const fin = req.query.fin ? new Date(`${req.query.fin}T23:59:59.999Z`) : new Date();
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || debut > fin) {
    throw new HttpError(400, "Période invalide.");
  }
  const lieuFilter = {};
  if (req.query.ville) lieuFilter.ville = { $regex: escapeRegex(req.query.ville), $options: "i" };
  if (req.query.categorieId) {
    if (!ObjectId.isValid(req.query.categorieId)) throw new HttpError(400, "Catégorie invalide.");
    lieuFilter.categorieId = new ObjectId(req.query.categorieId);
  }
  const matchingPlaces = Object.keys(lieuFilter).length
    ? await db.collection("lieux").find(lieuFilter).toArray()
    : null;
  const match = { date: { $gte: debut, $lte: fin } };
  if (matchingPlaces) match.lieuId = { $in: matchingPlaces.map(item => item._id) };
  const visites = await db.collection("visites").find(match).sort({ date: -1, _id: -1 }).toArray();
  const [lieux, visiteurs, categories] = await Promise.all([
    db.collection("lieux").find({}).toArray(),
    db.collection("visiteurs").find({}).toArray(),
    db.collection("categories").find({}).toArray()
  ]);
  const quote = value => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = [
    ["visiteur", "email", "lieu", "ville", "categorie", "date", "note"].join(","),
    ...visites.map(visite => {
      const lieu = lieux.find(item => item._id.equals(visite.lieuId));
      const visiteur = visiteurs.find(item => item._id.equals(visite.visiteurId));
      const categorie = lieu && categories.find(item => item._id.equals(lieu.categorieId));
      return [
        visiteur?.nom, visiteur?.email, lieu?.nom, lieu?.ville, categorie?.nom,
        visite.date.toISOString().slice(0, 10), visite.note
      ].map(quote).join(",");
    })
  ];
  res.type("text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="visites-tourisme.csv"');
  res.send(`\uFEFF${lines.join("\r\n")}`);
}));

router.get("/export-statistiques.csv", asyncHandler(async (req, res) => {
  const debut = req.query.debut ? new Date(req.query.debut) : new Date(new Date().getFullYear(), 0, 1);
  const fin = req.query.fin ? new Date(`${req.query.fin}T23:59:59.999Z`) : new Date();
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || debut > fin) {
    throw new HttpError(400, "Période invalide.");
  }
  const ville = String(req.query.ville ?? "").trim();
  const lieuFilter = {};
  if (ville) lieuFilter.ville = { $regex: escapeRegex(ville), $options: "i" };
  if (req.query.categorieId) {
    if (!ObjectId.isValid(req.query.categorieId)) throw new HttpError(400, "Catégorie invalide.");
    lieuFilter.categorieId = new ObjectId(req.query.categorieId);
  }
  const matchingPlaces = Object.keys(lieuFilter).length
    ? await db.collection("lieux").find(lieuFilter).toArray()
    : null;
  const match = { date: { $gte: debut, $lte: fin } };
  if (matchingPlaces) match.lieuId = { $in: matchingPlaces.map(item => item._id) };
  const [monthly, averages] = await Promise.all([
    db.collection("visites").aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$date" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]).toArray(),
    db.collection("visites").aggregate([
      { $match: match },
      { $group: { _id: "$lieuId", moyenne: { $avg: "$note" }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]).toArray()
  ]);
  const lieux = await db.collection("lieux").find({}).toArray();
  const quote = value => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = [["type", "periode_ou_lieu", "ville", "nombre_visites", "note_moyenne"].join(",")];
  for (const row of monthly) lines.push(["visites_par_mois", row._id, "", row.count, ""].map(quote).join(","));
  for (const row of averages) {
    const lieu = lieux.find(item => item._id.equals(row._id));
    lines.push(["note_moyenne", lieu?.nom, lieu?.ville, row.count, Number(row.moyenne.toFixed(2))].map(quote).join(","));
  }
  res.type("text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="statistiques-tourisme.csv"');
  res.send(`\uFEFF${lines.join("\r\n")}`);
}));

router.post("/neo4j", asyncHandler(async (req, res) => {
  const { visiteurId, visiteurA, visiteurB, lieuId, ville = "", categorieId = "" } = req.body;
  const sync = await lireStatutSync();
  const resultats = { sync };
  try {
    if (visiteurId) {
      if (!ObjectId.isValid(visiteurId)) throw new HttpError(400, "Visiteur invalide.");
      const visiteurs = await db.collection("visiteurs").findOne({ _id: new ObjectId(visiteurId) });
      if (!visiteurs) throw new HttpError(404, "Visiteur introuvable.");
      const suggestions = await lieuCategoriesAppreciees(visiteurId, ville);
      const visiteIds = await db.collection("visites").distinct("lieuId", { visiteurId: new ObjectId(visiteurId) });
      const idsVisites = new Set(visiteIds.map(id => id.toString()));
      if (categorieId && !ObjectId.isValid(categorieId)) throw new HttpError(400, "Catégorie invalide.");
      const suggestionIds = suggestions.filter(item => ObjectId.isValid(item.id)).map(item => new ObjectId(item.id));
      const lieuxMongo = await db.collection("lieux").find({
        _id: { $in: suggestionIds },
        ...(ville ? { ville: { $regex: escapeRegex(ville), $options: "i" } } : {}),
        ...(categorieId ? { categorieId: new ObjectId(categorieId) } : {})
      }).toArray();
      const lieuxParId = new Map(lieuxMongo.map(item => [item._id.toString(), item]));
      const categoriesMongo = await db.collection("categories").find({}).toArray();
      resultats.categoriesAppreciees = suggestions
        .filter(item => !idsVisites.has(item.id) && lieuxParId.has(item.id))
        .map(item => {
          const lieu = lieuxParId.get(item.id);
          return {
            ...item,
            nom: lieu.nom,
            ville: lieu.ville,
            categorie: categoriesMongo.find(cat => cat._id.equals(lieu.categorieId))?.nom ?? item.categorie
          };
        });
      resultats.visiteursCommuns = await visiteursCommun(visiteurId);
    }
    if (lieuId) {
      if (!ObjectId.isValid(lieuId)) throw new HttpError(400, "Lieu invalide.");
      resultats.lieuxProches = await lieuxProches(lieuId, ville);
    }
    if (visiteurA && visiteurB) {
      if (!ObjectId.isValid(visiteurA) || !ObjectId.isValid(visiteurB) || visiteurA === visiteurB) throw new HttpError(400, "Deux visiteurs distincts sont requis.");
      resultats.historiquesCommuns = await comparerHistoriques(visiteurA, visiteurB);
    }
  } catch (erreur) {
    if (erreur instanceof HttpError) throw erreur;
    resultats.neo4jDisponible = false;
    resultats.message = "Suggestions en attente de mise à jour : Neo4j est indisponible.";
  }
  res.json(resultats);
}));

export default router;
