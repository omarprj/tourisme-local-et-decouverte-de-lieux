import { Router } from "express";
import { asyncHandler, HttpError } from "../errors.js";
import { db } from "../db.js";
import { estAdmin, exigerAdmin } from "../lib/auth.js";
import { journal } from "../lib/journal.js";
import { lireId } from "../lib/validation.js";
import { voisinage } from "../services/graph.js";
import { csv, exporterVisites, lireFiltres, statistiques, synthese } from "../services/dashboardService.js";
import { nomPublic } from "../services/avisService.js";
import { rapportPdf } from "../services/pdfService.js";
import { decouvrir } from "../services/decouverteService.js";

const router = Router();

// Les statistiques sont anonymes. Les données d'un visiteur précis restent réservées à lui-même et à l'administrateur.
function exigerSoi(req, ...ids) {
  if (!estAdmin(req) && ids.some(id => id && String(id) !== String(req.compte.visiteurId))) {
    throw new HttpError(403, "Vous ne pouvez consulter que vos propres découvertes.");
  }
}

function envoyerCsv(res, fichier, contenu) {
  res.type("text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fichier}"`);
  res.send(contenu);
}

router.get("/", asyncHandler(async (req, res) => res.json(await statistiques(lireFiltres(req.query)))));

router.get("/synthese", asyncHandler(async (req, res) => res.json(await synthese(lireFiltres(req.query)))));

router.get("/export-visites.csv", exigerAdmin, asyncHandler(async (req, res) => {
  envoyerCsv(res, "visites.csv", await exporterVisites(lireFiltres(req.query)));
}));

router.get("/export-statistiques.pdf", exigerAdmin, asyncHandler(async (req, res) => {
  const filtres = lireFiltres(req.query);
  const [stats, s, categorie] = await Promise.all([
    statistiques(filtres), synthese(filtres), filtres.lieu.categorieId ? db.collection("categories").findOne({ _id: filtres.lieu.categorieId }) : null
  ]);
  const libelleFiltres = [req.query.ville ? String(req.query.ville).slice(0, 60) : "toutes les villes", categorie?.nom ?? "toutes les catégories"].join(", ");
  res.type("application/pdf");
  res.setHeader("Content-Disposition", 'attachment; filename="statistiques.pdf"');
  rapportPdf({ stats, synthese: s, filtres, libelleFiltres }).pipe(res);
}));

router.get("/export-statistiques.csv", exigerAdmin, asyncHandler(async (req, res) => {
  const { visitesParMois, moyennesParLieu } = await statistiques(lireFiltres(req.query));
  envoyerCsv(res, "statistiques.csv", csv([
    ["type", "mois_ou_lieu", "ville", "nombre_visites", "note_moyenne"],
    ...visitesParMois.map(x => ["visites_par_mois", x.mois, "", x.count, ""]),
    ...moyennesParLieu.map(x => ["note_moyenne", x.nom, x.ville, x.count, x.moyenne])
  ]));
}));

router.get("/graphe/:visiteurId", asyncHandler(async (req, res) => {
  const visiteurId = String(lireId(req.params.visiteurId, "Visiteur"));
  exigerSoi(req, visiteurId);
  try {
    res.json({ neo4jDisponible: true, ...await voisinage(visiteurId) });
  } catch (erreur) {
    journal.alerte("Neo4j indisponible.", { erreur });
    res.json({ neo4jDisponible: false });
  }
}));

router.post("/neo4j", asyncHandler(async (req, res) => {
  exigerSoi(req, req.body?.visiteurId, req.body?.visiteurA, req.body?.visiteurB);
  try {
    const resultat = await decouvrir(req.body ?? {});
    if (!estAdmin(req)) resultat.visiteursCommuns = resultat.visiteursCommuns?.map(v => ({ nom: nomPublic(v.nom), commun: v.commun }));
    res.json({ neo4jDisponible: true, ...resultat });
  } catch (erreur) {
    if (erreur instanceof HttpError || erreur.name?.startsWith("Mongo")) throw erreur;
    journal.alerte("Neo4j indisponible.", { erreur });
    res.json({ neo4jDisponible: false, message: "Neo4j est indisponible : les suggestions sont en attente de mise à jour." });
  }
}));

export default router;
