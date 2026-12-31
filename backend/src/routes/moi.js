// Espace personnel : chaque route agit uniquement sur le compte connecté.
import { ObjectId } from "mongodb";
import { Router } from "express";
import { db, transaction, verrouiller } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { profilPublic } from "../lib/auth.js";
import { lireCoordonnee, lireId, lirePagination, lireTexte, paginer } from "../lib/validation.js";
import { enregistrerAvis, exigerEmailVerifie, exigerProfil, lireCommentaire } from "../services/avisService.js";
import { assurerProfil, changerMotDePasse, modifierProfil } from "../services/compteService.js";
import { completerLieux } from "../services/lieuService.js";
import { listerNotifications, toutLire } from "../services/notificationService.js";
import { recommander } from "../services/recommandation.js";
import { enfiler, operationFavori } from "../services/syncQueue.js";
import { creerVisite, modifierVisite, supprimerVisite } from "../services/visiteService.js";

const router = Router();
const favoris = () => db.collection("favoris");

router.get("/", asyncHandler(async (req, res) => {
  const compte = await assurerProfil(req.compte);
  const visiteur = compte.visiteurId ? await db.collection("visiteurs").findOne({ _id: compte.visiteurId }) : null;
  res.json({ ...profilPublic(compte), profilEnAttente: Boolean(compte.profilEnAttente), preferences: visiteur?.preferences ?? { categories: [], villes: [] } });
}));
router.patch("/", asyncHandler(async (req, res) => res.json(profilPublic(await modifierProfil(req.compte, req.body)))));
router.put("/mot-de-passe", asyncHandler(async (req, res) => {
  await changerMotDePasse(req.compte._id, req.sessionId, req.body);
  res.status(204).end();
}));

router.put("/preferences", asyncHandler(async (req, res) => {
  const { categories, villes } = req.body ?? {};
  if (!Array.isArray(categories) || !Array.isArray(villes) || categories.length > 50 || villes.length > 50) throw new HttpError(400, "Préférences invalides.");
  const ids = [...new Set(categories.map(c => String(lireId(c, "Catégorie"))))].map(id => new ObjectId(id));
  if (await db.collection("categories").countDocuments({ _id: { $in: ids } }) !== ids.length) throw new HttpError(404, "Catégorie introuvable.");
  const preferences = { categories: ids, villes: [...new Set(villes.map(v => lireTexte(v, "Ville", { max: 60 })))] };
  await db.collection("visiteurs").updateOne({ _id: exigerProfil(req.compte) }, { $set: { preferences } });
  res.json(preferences);
}));

router.get("/recommandations", asyncHandler(async (req, res) => {
  const visiteur = await db.collection("visiteurs").findOne({ _id: exigerProfil(req.compte) });
  if (!visiteur) throw new HttpError(404, "Visiteur introuvable.");
  const latitude = lireCoordonnee(req.query.latitude, "Latitude", 90), longitude = lireCoordonnee(req.query.longitude, "Longitude", 180);
  res.json(await recommander(visiteur, {
    ville: lireTexte(req.query.ville, "Ville", { max: 60, facultatif: true }),
    categorieId: req.query.categorieId ? lireId(req.query.categorieId, "Catégorie") : null,
    position: latitude !== null && longitude !== null ? { latitude, longitude } : null,
    limite: lirePagination(req.query, 50).limite
  }));
}));

router.get("/favoris", asyncHandler(async (req, res) => {
  const liste = await favoris().find({ visiteurId: exigerProfil(req.compte) }).sort({ date: -1 }).toArray();
  res.json(req.query.ids ? liste.map(f => f.lieuId) : await completerLieux(liste.map(f => String(f.lieuId))));
}));
router.put("/favoris/:lieuId", asyncHandler(async (req, res) => {
  const visiteurId = exigerProfil(req.compte), lieuId = lireId(req.params.lieuId, "Lieu");
  await transaction(async session => {
    if (!await verrouiller("visiteurs", visiteurId, session) || !await verrouiller("lieux", lieuId, session)) throw new HttpError(404, "Lieu introuvable.");
    const { upsertedCount } = await favoris().updateOne({ visiteurId, lieuId }, { $setOnInsert: { date: new Date() } }, { upsert: true, session });
    if (upsertedCount) await enfiler(session, operationFavori(visiteurId, lieuId));
  });
  res.status(204).end();
}));
router.delete("/favoris/:lieuId", asyncHandler(async (req, res) => {
  const visiteurId = exigerProfil(req.compte), lieuId = lireId(req.params.lieuId, "Lieu");
  await transaction(async session => {
    const { deletedCount } = await favoris().deleteOne({ visiteurId, lieuId }, { session });
    if (deletedCount) await enfiler(session, operationFavori(visiteurId, lieuId));
  });
  res.status(204).end();
}));

router.get("/visites", asyncHandler(async (req, res) => {
  const visiteurId = exigerProfil(req.compte), pagination = lirePagination(req.query);
  const visites = db.collection("visites");
  const [liste, total, resume, avis] = await Promise.all([
    visites.find({ visiteurId }).sort({ date: -1, _id: -1 }).skip((pagination.page - 1) * pagination.limite).limit(pagination.limite).toArray(),
    visites.countDocuments({ visiteurId }),
    visites.aggregate([{ $match: { visiteurId } }, { $group: { _id: "$lieuId", somme: { $sum: "$note" }, n: { $sum: 1 } } }]).toArray(),
    db.collection("avis").find({ visiteurId }, { projection: { lieuId: 1, commentaire: 1 } }).toArray()
  ]);
  const lieux = new Map((await completerLieux([...new Set(liste.map(v => String(v.lieuId)))])).map(l => [String(l._id), l]));
  const textes = new Map(avis.map(a => [String(a.lieuId), a.commentaire]));
  res.json({
    ...paginer(liste.map(v => ({ ...v, lieu: lieux.get(String(v.lieuId)), commentaire: textes.get(String(v.lieuId)) ?? "" })), total, pagination),
    lieuxDistincts: resume.length, noteMoyenne: total ? Math.round(resume.reduce((s, x) => s + x.somme, 0) / total * 100) / 100 : null
  });
}));
router.post("/visites", asyncHandler(async (req, res) => {
  const visiteurId = exigerProfil(req.compte);
  const { lieuId, date, note, commentaire } = req.body ?? {};
  const texte = commentaire ? lireCommentaire(commentaire) : "";
  if (texte) exigerEmailVerifie(req.compte);
  res.status(201).json(await creerVisite({ visiteurId: String(visiteurId), lieuId, date, note },
    texte && ((session, visite) => enregistrerAvis(visiteurId, visite.lieuId, texte, session))));
}));
// Une visite d'un autre visiteur est « introuvable » : son existence n'est pas révélée.
router.patch("/visites/:id", asyncHandler(async (req, res) => res.json(await modifierVisite(req.params.id, req.body, exigerProfil(req.compte)))));
router.delete("/visites/:id", asyncHandler(async (req, res) => {
  await supprimerVisite(req.params.id, exigerProfil(req.compte));
  res.status(204).end();
}));

router.get("/notifications", asyncHandler(async (req, res) => res.json(await listerNotifications(req.compte._id))));
router.post("/notifications/lues", asyncHandler(async (req, res) => {
  await toutLire(req.compte._id);
  res.status(204).end();
}));

export default router;
