import { Router } from "express";
import { ObjectId } from "mongodb";
import { client, db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";

const router = Router();
async function sync(session, entiteId, operation, refs) {
  const version = await db.collection("sync").countDocuments({}, { session });
  await db.collection("sync").insertOne({
    typeEntite: "Proximite", entiteId, operation, version: version + 1,
    etat: "pending", dateModification: new Date(), refs,
    status: "pending", createdAt: new Date()
  }, { session });
}

function paire(a, b) {
  const texteA = a.toString();
  const texteB = b.toString();
  return texteA < texteB ? [a, b] : [b, a];
}

router.get("/", asyncHandler(async (_req, res) => res.json(await db.collection("proximites").find({}).toArray())));
router.post("/", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.body?.lieuAId) || !ObjectId.isValid(req.body?.lieuBId)) throw new HttpError(400, "Deux lieux sont requis.");
  const lieuAId = new ObjectId(req.body.lieuAId);
  const lieuBId = new ObjectId(req.body.lieuBId);
  if (lieuAId.equals(lieuBId)) throw new HttpError(400, "Un lieu ne peut pas être proche de lui-même.");
  const [lieuA, lieuB] = await Promise.all([
    db.collection("lieux").findOne({ _id: lieuAId }),
    db.collection("lieux").findOne({ _id: lieuBId })
  ]);
  if (!lieuA || !lieuB) throw new HttpError(404, "Lieu introuvable.");
  if (lieuA.ville !== lieuB.ville) throw new HttpError(400, "Une proximité ne peut relier que deux lieux de la même ville.");
  const [lieuAOrdre, lieuBOrdre] = paire(lieuAId, lieuBId);
  const session = client.startSession();
  let proximite;
  try {
    await session.withTransaction(async () => {
      if (await db.collection("proximites").findOne({ lieuAId: lieuAOrdre, lieuBId: lieuBOrdre }, { session })) throw new HttpError(409, "Cette proximité existe déjà.");
      proximite = { lieuAId: lieuAOrdre, lieuBId: lieuBOrdre };
      const result = await db.collection("proximites").insertOne(proximite, { session });
      proximite._id = result.insertedId;
      await sync(session, proximite._id.toString(), "upsert", proximite);
    });
  } finally { await session.endSession(); }
  res.status(201).json(proximite);
}));
router.delete("/:id", asyncHandler(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) throw new HttpError(400, "Identifiant invalide.");
  const id = new ObjectId(req.params.id);
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const existante = await db.collection("proximites").findOne({ _id: id }, { session });
      if (!existante) throw new HttpError(404, "Proximité introuvable.");
      await db.collection("proximites").deleteOne({ _id: id }, { session });
      await sync(session, id.toString(), "delete", existante);
    });
  } finally { await session.endSession(); }
  res.status(204).end();
}));

export default router;
