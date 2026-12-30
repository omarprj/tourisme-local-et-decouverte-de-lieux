import { Router } from "express";
import { asyncHandler, HttpError } from "../errors.js";
import { lireId } from "../lib/validation.js";
import { voisinage } from "../services/graph.js";
import { csv, exporterVisites, lireFiltres, statistiques, synthese } from "../services/dashboardService.js";
import { decouvrir } from "../services/decouverteService.js";

const router = Router();

function envoyerCsv(res, fichier, contenu) {
  res.type("text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fichier}"`);
  res.send(contenu);
}

router.get("/", asyncHandler(async (req, res) => res.json(await statistiques(lireFiltres(req.query)))));

router.get("/synthese", asyncHandler(async (req, res) => res.json(await synthese(lireFiltres(req.query)))));

router.get("/export-visites.csv", asyncHandler(async (req, res) => {
  envoyerCsv(res, "visites.csv", await exporterVisites(lireFiltres(req.query)));
}));

router.get("/export-statistiques.csv", asyncHandler(async (req, res) => {
  const { visitesParMois, moyennesParLieu } = await statistiques(lireFiltres(req.query));
  envoyerCsv(res, "statistiques.csv", csv([
    ["type", "mois_ou_lieu", "ville", "nombre_visites", "note_moyenne"],
    ...visitesParMois.map(x => ["visites_par_mois", x.mois, "", x.count, ""]),
    ...moyennesParLieu.map(x => ["note_moyenne", x.nom, x.ville, x.count, x.moyenne])
  ]));
}));

router.get("/graphe/:visiteurId", asyncHandler(async (req, res) => {
  const visiteurId = String(lireId(req.params.visiteurId, "Visiteur"));
  try {
    res.json({ neo4jDisponible: true, ...await voisinage(visiteurId) });
  } catch (erreur) {
    console.error("Neo4j indisponible :", erreur.message);
    res.json({ neo4jDisponible: false });
  }
}));

router.post("/neo4j", asyncHandler(async (req, res) => {
  try {
    res.json({ neo4jDisponible: true, ...await decouvrir(req.body ?? {}) });
  } catch (erreur) {
    if (erreur instanceof HttpError || erreur.name?.startsWith("Mongo")) throw erreur;
    console.error("Neo4j indisponible :", erreur.message);
    res.json({ neo4jDisponible: false, message: "Neo4j est indisponible : les suggestions sont en attente de mise à jour." });
  }
}));

export default router;
