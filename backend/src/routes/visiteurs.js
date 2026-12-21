import { Router } from "express";
import { ObjectId } from "mongodb";
import { client, db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";

const router = Router();
async function sync(session, entiteId, operation) {
  const version = await db.collection("sync").countDocuments({}, { session });
  await db.collection("sync").insertOne({
    typeEntite: "Visiteur", entiteId, operation, version: version + 1,
    etat: "pending", dateModification: new Date(), refs: {},
    status: "pending", createdAt: new Date()
  }, { session });
}

router.get("/", asyncHandler(async (_req, res) => {
  res.json(await db.collection("visiteurs").find({}).sort({ nom: 1 }).toArray());
}));

router.post("/", asyncHandler(async (req, res) => {
  const nom = String(req.body?.nom ?? "").trim();
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!nom || !email) throw new HttpError(400, "Le nom et l’e-mail sont requis.");
  const session = client.startSession();
  let visiteur;
  try {
    await session.withTransaction(async () => {
      if (await db.collection("visiteurs").findOne({ email }, { session })) throw new HttpError(409, "Cet e-mail est déjà utilisé.");
      visiteur = { nom, email };
      const result = await db.collection("visiteurs").insertOne(visiteur, { session });
      visiteur._id = result.insertedId;
      await sync(session, visiteur._id.toString(), "upsert");
    });
  } finally { await session.endSession(); }
  res.status(201).json(visiteur);
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) throw new HttpError(400, "Identifiant invalide.");
  const id = new ObjectId(req.params.id);
  const session = client.startSession();
  let visiteur;
  try {
    await session.withTransaction(async () => {
      const existant = await db.collection("visiteurs").findOne({ _id: id }, { session });
      if (!existant) throw new HttpError(404, "Visiteur introuvable.");
      const modification = {};
      if (req.body.nom !== undefined) modification.nom = String(req.body.nom).trim();
      if (req.body.email !== undefined) modification.email = String(req.body.email).trim().toLowerCase();
      if (!modification.nom && !existant.nom) throw new HttpError(400, "Le nom est requis.");
      await db.collection("visiteurs").updateOne({ _id: id }, { $set: modification }, { session });
      visiteur = { ...existant, ...modification };
      await sync(session, id.toString(), "upsert");
    });
  } finally { await session.endSession(); }
  res.json(visiteur);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) throw new HttpError(400, "Identifiant invalide.");
  const id = new ObjectId(req.params.id);
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      if (await db.collection("visites").countDocuments({ visiteurId: id }, { session })) throw new HttpError(409, "Impossible de supprimer un visiteur encore référencé dans une visite.");
      await db.collection("visiteurs").deleteOne({ _id: id }, { session });
      await sync(session, id.toString(), "delete");
    });
  } finally { await session.endSession(); }
  res.status(204).end();
}));

export default router;
