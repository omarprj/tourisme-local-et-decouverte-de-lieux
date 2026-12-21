import { Router } from "express";
import { ObjectId } from "mongodb";
import { client, db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";

const router = Router();
const lireId = (value, label = "Identifiant") => {
  if (!ObjectId.isValid(value)) throw new HttpError(400, `${label} invalide.`);
  return new ObjectId(value);
};

async function sync(session, typeEntite, entiteId, operation, refs = {}) {
  const version = await db.collection("sync").countDocuments({}, { session });
  await db.collection("sync").insertOne({
    typeEntite, entiteId, operation, version: version + 1,
    etat: "pending", dateModification: new Date(), refs,
    status: "pending", createdAt: new Date()
  }, { session });
}

router.get("/", asyncHandler(async (req, res) => {
  const filtre = {};
  if (req.query.categorieId) filtre.categorieId = lireId(req.query.categorieId, "La catégorie");
  if (req.query.ville) filtre.ville = { $regex: req.query.ville, $options: "i" };
  if (req.query.recherche) filtre.nom = { $regex: req.query.recherche, $options: "i" };
  res.json(await db.collection("lieux").find(filtre).sort({ ville: 1, nom: 1 }).toArray());
}));

router.post("/", asyncHandler(async (req, res) => {
  const { nom, ville, categorieId, description = "" } = req.body;
  if (!nom?.trim() || !ville?.trim() || !ObjectId.isValid(categorieId)) throw new HttpError(400, "Nom, ville et catégorie sont requis.");
  const categorieObjectId = new ObjectId(categorieId);
  const session = client.startSession();
  let lieu;
  try {
    await session.withTransaction(async () => {
      const categorie = await db.collection("categories").findOne({ _id: categorieObjectId }, { session });
      if (!categorie) throw new HttpError(404, "Catégorie introuvable.");
      lieu = { nom: nom.trim(), ville: ville.trim(), categorieId: categorieObjectId, description: description.trim?.() ?? "" };
      const result = await db.collection("lieux").insertOne(lieu, { session });
      lieu._id = result.insertedId;
      await sync(session, "Lieu", lieu._id.toString(), "upsert", { categorieId: categorieObjectId.toString() });
    });
  } finally { await session.endSession(); }
  res.status(201).json(lieu);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const id = lireId(req.params.id, "Le lieu");
  const session = client.startSession();
  let lieu;
  try {
    await session.withTransaction(async () => {
      const existant = await db.collection("lieux").findOne({ _id: id }, { session });
      if (!existant) throw new HttpError(404, "Lieu introuvable.");
      const modification = {};
      if (req.body.nom !== undefined) modification.nom = String(req.body.nom).trim();
      if (req.body.ville !== undefined) modification.ville = String(req.body.ville).trim();
      if (req.body.description !== undefined) modification.description = String(req.body.description);
      if (req.body.categorieId !== undefined) {
        if (!ObjectId.isValid(req.body.categorieId)) throw new HttpError(400, "Catégorie invalide.");
        const categorieId = new ObjectId(req.body.categorieId);
        if (!await db.collection("categories").findOne({ _id: categorieId }, { session })) throw new HttpError(404, "Catégorie introuvable.");
        modification.categorieId = categorieId;
      }
      if (!modification.nom || !modification.ville) {
        if (modification.nom === "") throw new HttpError(400, "Le nom est requis.");
        if (modification.ville === "") throw new HttpError(400, "La ville est requise.");
      }
      await db.collection("lieux").updateOne({ _id: id }, { $set: modification }, { session });
      const final = { ...existant, ...modification };
      if (await db.collection("proximites").countDocuments({ $or: [{ lieuAId: id }, { lieuBId: id }] }, { session })) {
        const invalides = await db.collection("proximites").find({ $or: [{ lieuAId: id }, { lieuBId: id }] }).toArray();
        for (const proximite of invalides) {
          const autre = await db.collection("lieux").findOne({ _id: proximite.lieuAId.equals(id) ? proximite.lieuBId : proximite.lieuAId }, { session });
          if (!autre || autre.ville !== final.ville) throw new HttpError(400, "Le changement de ville rend une proximité invalide.");
        }
      }
      lieu = final;
      await sync(session, "Lieu", id.toString(), "upsert", { categorieId: final.categorieId.toString() });
    });
  } finally { await session.endSession(); }
  res.json(lieu);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const id = lireId(req.params.id, "Le lieu");
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      if (await db.collection("visites").countDocuments({ lieuId: id }, { session })) throw new HttpError(409, "Impossible de supprimer un lieu encore référencé dans une visite.");
      await db.collection("lieux").deleteOne({ _id: id }, { session });
      await db.collection("proximites").deleteMany({ $or: [{ lieuAId: id }, { lieuBId: id }] }, { session });
      await sync(session, "Lieu", id.toString(), "delete", {});
    });
  } finally { await session.endSession(); }
  res.status(204).end();
}));

export default router;
