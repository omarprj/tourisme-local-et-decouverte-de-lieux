import { Router } from "express";
import { db, transaction, verrouiller } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { echapperRegex, lireCoordonnee, lireId, lireTexte } from "../lib/validation.js";
import { ficheLieu } from "../services/dashboardService.js";
import { enfiler } from "../services/syncQueue.js";

const router = Router();
const lieux = () => db.collection("lieux");

function lireChamps(body = {}, partiel = false) {
  const champs = {};
  if (!partiel || body.nom !== undefined) champs.nom = lireTexte(body.nom, "Nom");
  if (!partiel || body.ville !== undefined) champs.ville = lireTexte(body.ville, "Ville", { max: 60 });
  if (!partiel || body.categorieId !== undefined) champs.categorieId = lireId(body.categorieId, "Catégorie");
  if (!partiel || body.description !== undefined) {
    champs.description = lireTexte(body.description, "Description", { max: 500, facultatif: true });
  }
  if (!partiel || body.latitude !== undefined || body.longitude !== undefined) {
    champs.latitude = lireCoordonnee(body.latitude, "Latitude", 90);
    champs.longitude = lireCoordonnee(body.longitude, "Longitude", 180);
    if ((champs.latitude === null) !== (champs.longitude === null)) {
      throw new HttpError(400, "Indiquez la latitude et la longitude, ou aucune des deux.");
    }
  }
  return champs;
}

async function exigerCategorie(categorieId, session) {
  if (!await verrouiller("categories", categorieId, session)) throw new HttpError(404, "Catégorie introuvable.");
}

router.get("/", asyncHandler(async (req, res) => {
  const filtre = {};
  if (req.query.categorieId) filtre.categorieId = lireId(req.query.categorieId, "Catégorie");
  if (req.query.ville) filtre.ville = { $regex: `^${echapperRegex(req.query.ville)}$`, $options: "i" };
  if (req.query.recherche) filtre.nom = { $regex: echapperRegex(req.query.recherche), $options: "i" };
  res.json(await lieux().find(filtre, { projection: { verrou: 0 } }).sort({ ville: 1, nom: 1 }).toArray());
}));

router.get("/:id/fiche", asyncHandler(async (req, res) => res.json(await ficheLieu(req.params.id))));

router.post("/", asyncHandler(async (req, res) => {
  const champs = lireChamps(req.body);
  const lieu = await transaction(async session => {
    await exigerCategorie(champs.categorieId, session);
    const document = { ...champs };
    await lieux().insertOne(document, { session });
    await enfiler(session, { typeEntite: "Lieu", entiteId: document._id });
    return document;
  });
  res.status(201).json(lieu);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Lieu");
  const champs = lireChamps(req.body, true);
  if (!Object.keys(champs).length) throw new HttpError(400, "Aucune modification fournie.");
  const lieu = await transaction(async session => {
    const existant = await verrouiller("lieux", _id, session);
    if (!existant) throw new HttpError(404, "Lieu introuvable.");
    if (champs.categorieId) await exigerCategorie(champs.categorieId, session);
    if (champs.ville && champs.ville !== existant.ville &&
        await db.collection("proximites").findOne({ $or: [{ lieuAId: _id }, { lieuBId: _id }] }, { session })) {
      throw new HttpError(409, "Retirez d'abord les proximités de ce lieu : elles exigent la même ville.");
    }
    await lieux().updateOne({ _id }, { $set: champs }, { session });
    await enfiler(session, { typeEntite: "Lieu", entiteId: _id });
    const { verrou, ...propre } = { ...existant, ...champs };
    return propre;
  });
  res.json(lieu);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Lieu");
  await transaction(async session => {
    const { deletedCount } = await lieux().deleteOne({ _id }, { session });
    if (!deletedCount) throw new HttpError(404, "Lieu introuvable.");
    if (await db.collection("visites").findOne({ lieuId: _id }, { session })) {
      throw new HttpError(409, "Impossible de supprimer un lieu référencé dans une visite.");
    }
    await db.collection("proximites").deleteMany({ $or: [{ lieuAId: _id }, { lieuBId: _id }] }, { session });
    await enfiler(session, { typeEntite: "Lieu", entiteId: _id, operation: "delete" });
  });
  res.status(204).end();
}));

export default router;
