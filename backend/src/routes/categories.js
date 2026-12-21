import { Router } from "express";
import { ObjectId } from "mongodb";
import { client, db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";

const router = Router();
async function sync(session, entiteId, operation) {
  const version = await db.collection("sync").countDocuments({}, { session });
  await db.collection("sync").insertOne({
    typeEntite: "Categorie", entiteId, operation, version: version + 1,
    etat: "pending", dateModification: new Date(), refs: {},
    status: "pending", createdAt: new Date()
  }, { session });
}

router.get("/", asyncHandler(async (_req, res) => res.json(await db.collection("categories").find({}).sort({ nom: 1 }).toArray())));
router.post("/", asyncHandler(async (req, res) => {
  const nom = String(req.body?.nom ?? "").trim();
  if (!nom) throw new HttpError(400, "Le nom est requis.");
  const session = client.startSession();
  let categorie;
  try {
    await session.withTransaction(async () => {
      categorie = { nom };
      const result = await db.collection("categories").insertOne(categorie, { session });
      categorie._id = result.insertedId;
      await sync(session, categorie._id.toString(), "upsert");
    });
  } finally { await session.endSession(); }
  res.status(201).json(categorie);
}));
router.patch("/:id", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) throw new HttpError(400, "Identifiant invalide.");
  const id = new ObjectId(req.params.id);
  const nom = String(req.body?.nom ?? "").trim();
  if (!nom) throw new HttpError(400, "Le nom est requis.");
  const session = client.startSession();
  let categorie;
  try {
    await session.withTransaction(async () => {
      if (!await db.collection("categories").findOne({ _id: id }, { session })) throw new HttpError(404, "Catégorie introuvable.");
      await db.collection("categories").updateOne({ _id: id }, { $set: { nom } }, { session });
      categorie = { _id: id, nom };
      await sync(session, id.toString(), "upsert");
    });
  } finally { await session.endSession(); }
  res.json(categorie);
}));
router.delete("/:id", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) throw new HttpError(400, "Identifiant invalide.");
  const id = new ObjectId(req.params.id);
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      if (await db.collection("lieux").countDocuments({ categorieId: id }, { session })) throw new HttpError(409, "Impossible de supprimer une catégorie associée à des lieux.");
      await db.collection("categories").deleteOne({ _id: id }, { session });
      await sync(session, id.toString(), "delete");
    });
  } finally { await session.endSession(); }
  res.status(204).end();
}));

export default router;
