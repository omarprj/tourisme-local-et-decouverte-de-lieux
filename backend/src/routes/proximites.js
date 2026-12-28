import { Router } from "express";
import { db, transaction, verrouiller } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { lireId } from "../lib/validation.js";
import { enfiler } from "../services/syncQueue.js";

const router = Router();
const proximites = () => db.collection("proximites");
const refs = p => ({ lieuAId: String(p.lieuAId), lieuBId: String(p.lieuBId) });

router.get("/", asyncHandler(async (_req, res) => res.json(await proximites().find({}).toArray())));

router.post("/", asyncHandler(async (req, res) => {
  // Ordre fixe des identifiants : une seule proximité par paire.
  const [lieuAId, lieuBId] = [lireId(req.body?.lieuAId, "Premier lieu"), lireId(req.body?.lieuBId, "Deuxième lieu")]
    .sort((a, b) => String(a).localeCompare(String(b)));
  if (lieuAId.equals(lieuBId)) throw new HttpError(400, "Un lieu ne peut pas être proche de lui-même.");
  const proximite = await transaction(async session => {
    const lieuA = await verrouiller("lieux", lieuAId, session);
    const lieuB = await verrouiller("lieux", lieuBId, session);
    if (!lieuA || !lieuB) throw new HttpError(404, "Lieu introuvable.");
    if (lieuA.ville !== lieuB.ville) throw new HttpError(400, "Une proximité relie deux lieux de la même ville.");
    if (await proximites().findOne({ lieuAId, lieuBId }, { session })) {
      throw new HttpError(409, "Cette proximité existe déjà.");
    }
    const document = { lieuAId, lieuBId };
    await proximites().insertOne(document, { session });
    await enfiler(session, { typeEntite: "Proximite", entiteId: document._id, refs: refs(document) });
    return document;
  });
  res.status(201).json(proximite);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Proximité");
  await transaction(async session => {
    const existante = await proximites().findOneAndDelete({ _id }, { session });
    if (!existante) throw new HttpError(404, "Proximité introuvable.");
    await enfiler(session, { typeEntite: "Proximite", entiteId: _id, operation: "delete", refs: refs(existante) });
  });
  res.status(204).end();
}));

export default router;
