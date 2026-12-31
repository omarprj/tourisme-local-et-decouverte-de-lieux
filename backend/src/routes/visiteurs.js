import { Router } from "express";
import { db, transaction } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { lireEmail, lireId, lireTexte } from "../lib/validation.js";
import { activiteVisiteurs } from "../services/dashboardService.js";
import { recommander } from "../services/recommandation.js";
import { enfiler } from "../services/syncQueue.js";

const router = Router();
const visiteurs = () => db.collection("visiteurs");
const projection = { verrou: 0 };

router.get("/", asyncHandler(async (_req, res) => {
  res.json(await visiteurs().find({}, { projection }).sort({ nom: 1 }).toArray());
}));

router.get("/activite", asyncHandler(async (_req, res) => res.json(await activiteVisiteurs())));

router.get("/:id/recommandations", asyncHandler(async (req, res) => {
  const visiteur = await visiteurs().findOne({ _id: lireId(req.params.id, "Visiteur") });
  if (!visiteur) throw new HttpError(404, "Visiteur introuvable.");
  res.json(await recommander(visiteur));
}));

router.post("/", asyncHandler(async (req, res) => {
  const donnees = { nom: lireTexte(req.body?.nom, "Nom"), email: lireEmail(req.body?.email) };
  const visiteur = await transaction(async session => {
    const document = { ...donnees };
    await visiteurs().insertOne(document, { session });
    await enfiler(session, { typeEntite: "Visiteur", entiteId: document._id });
    return document;
  });
  res.status(201).json(visiteur);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Visiteur");
  const modification = {};
  if (req.body?.nom !== undefined) modification.nom = lireTexte(req.body.nom, "Nom");
  if (req.body?.email !== undefined) modification.email = lireEmail(req.body.email);
  if (!Object.keys(modification).length) throw new HttpError(400, "Aucune modification fournie.");
  const visiteur = await transaction(async session => {
    const apres = await visiteurs().findOneAndUpdate(
      { _id }, { $set: modification }, { session, returnDocument: "after", projection }
    );
    if (!apres) throw new HttpError(404, "Visiteur introuvable.");
    await enfiler(session, { typeEntite: "Visiteur", entiteId: _id });
    return apres;
  });
  res.json(visiteur);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Visiteur");
  await transaction(async session => {
    const { deletedCount } = await visiteurs().deleteOne({ _id }, { session });
    if (!deletedCount) throw new HttpError(404, "Visiteur introuvable.");
    if (await db.collection("visites").findOne({ visiteurId: _id }, { session })) {
      throw new HttpError(409, "Impossible de supprimer un visiteur référencé dans une visite.");
    }
    if (await db.collection("utilisateurs").findOne({ visiteurId: _id }, { session })) {
      throw new HttpError(409, "Ce visiteur est relié à un compte. Supprimez le compte depuis la page Utilisateurs.");
    }
    for (const nom of ["favoris", "avis"]) await db.collection(nom).deleteMany({ visiteurId: _id }, { session });
    await enfiler(session, { typeEntite: "Visiteur", entiteId: _id, operation: "delete" });
  });
  res.status(204).end();
}));

export default router;
