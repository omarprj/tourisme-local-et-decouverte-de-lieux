import { Router } from "express";
import { db, transaction, verrouiller } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { exigerAdmin } from "../lib/auth.js";
import { lireChoix, lireId, lirePagination, lireTexte, paginer } from "../lib/validation.js";
import { exigerEmailVerifie } from "../services/avisService.js";
import { notifier, notifierAdministrateurs } from "../services/notificationService.js";

const router = Router();
const signalements = () => db.collection("signalements");
const TYPES = { ferme: "Lieu fermé", incorrect: "Information incorrecte", position: "Mauvaise position", autre: "Autre problème" };
const STATUTS = ["nouveau", "traite", "rejete"];

router.post("/", asyncHandler(async (req, res) => {
  exigerEmailVerifie(req.compte);
  const signalement = {
    lieuId: lireId(req.body?.lieuId, "Lieu"), type: lireChoix(req.body?.type, "Type", Object.keys(TYPES)),
    message: lireTexte(req.body?.message, "Message", { max: 500, facultatif: true }), compteId: req.compte._id, statut: "nouveau", date: new Date()
  };
  await transaction(async session => {
    const lieu = await verrouiller("lieux", signalement.lieuId, session);
    if (!lieu) throw new HttpError(404, "Lieu introuvable.");
    if (await signalements().findOne({ lieuId: signalement.lieuId, compteId: req.compte._id, statut: "nouveau" }, { session })) {
      throw new HttpError(409, "Vous avez déjà signalé ce lieu. Votre signalement est en cours d'examen.");
    }
    await signalements().insertOne({ ...signalement }, { session });
    await notifierAdministrateurs(`Nouveau signalement : ${TYPES[signalement.type].toLowerCase()} (${lieu.nom}).`, "moderation", session);
  });
  res.status(201).json({ message: "Merci. Votre signalement a été transmis à l'administrateur." });
}));

router.use(exigerAdmin);

router.get("/", asyncHandler(async (req, res) => {
  const pagination = lirePagination(req.query);
  const filtre = req.query.statut ? { statut: lireChoix(req.query.statut, "Statut", STATUTS) } : {};
  const [liste, total] = await Promise.all([
    signalements().aggregate([
      { $match: filtre }, { $sort: { date: -1, _id: -1 } }, { $skip: (pagination.page - 1) * pagination.limite }, { $limit: pagination.limite },
      { $lookup: { from: "lieux", localField: "lieuId", foreignField: "_id", as: "l" } },
      { $lookup: { from: "utilisateurs", localField: "compteId", foreignField: "_id", as: "c" } },
      { $project: { lieuId: 1, type: 1, message: 1, statut: 1, date: 1, lieu: { $first: "$l.nom" }, ville: { $first: "$l.ville" }, auteur: { $first: "$c.nom" } } }
    ]).toArray(),
    signalements().countDocuments(filtre)
  ]);
  res.json(paginer(liste, total, pagination));
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const _id = lireId(req.params.id, "Signalement"), statut = lireChoix(req.body?.statut, "Statut", STATUTS);
  await transaction(async session => {
    const avant = await signalements().findOneAndUpdate({ _id }, { $set: { statut, dateTraitement: new Date() } }, { session });
    if (!avant) throw new HttpError(404, "Signalement introuvable.");
    if (avant.statut === statut || statut === "nouveau") return;
    const lieu = await db.collection("lieux").findOne({ _id: avant.lieuId }, { session });
    await notifier(avant.compteId, `Votre signalement sur « ${lieu?.nom} » a été ${statut === "traite" ? "traité. Merci" : "examiné, sans suite"}.`, `lieu/${avant.lieuId}`, session);
  });
  res.status(204).end();
}));

export default router;
