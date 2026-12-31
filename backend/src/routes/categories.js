import { Router } from "express";
import { db, transaction } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { viderCache } from "../lib/cache.js";
import { lireId, lireTexte } from "../lib/validation.js";
import { enfiler } from "../services/syncQueue.js";

const router = Router();
const categories = () => db.collection("categories");
const projection = { verrou: 0 };

router.get("/", asyncHandler(async (_req, res) => {
  res.json(await categories().find({}, { projection }).sort({ nom: 1 }).toArray());
}));

router.post("/", asyncHandler(async (req, res) => {
  const nom = lireTexte(req.body?.nom, "Nom", { max: 60 });
  const categorie = await transaction(async session => {
    const document = { nom };
    await categories().insertOne(document, { session });
    await enfiler(session, { typeEntite: "Categorie", entiteId: document._id });
    return document;
  });
  viderCache();
  res.status(201).json(categorie);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Catégorie");
  const nom = lireTexte(req.body?.nom, "Nom", { max: 60 });
  await transaction(async session => {
    const { matchedCount } = await categories().updateOne({ _id }, { $set: { nom } }, { session });
    if (!matchedCount) throw new HttpError(404, "Catégorie introuvable.");
    await enfiler(session, { typeEntite: "Categorie", entiteId: _id });
  });
  viderCache();
  res.json({ _id, nom });
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Catégorie");
  await transaction(async session => {
    const { deletedCount } = await categories().deleteOne({ _id }, { session });
    if (!deletedCount) throw new HttpError(404, "Catégorie introuvable.");
    if (await db.collection("lieux").findOne({ categorieId: _id }, { session })) {
      throw new HttpError(409, "Impossible de supprimer une catégorie associée à des lieux.");
    }
    await enfiler(session, { typeEntite: "Categorie", entiteId: _id, operation: "delete" });
  });
  res.status(204).end();
}));

export default router;
