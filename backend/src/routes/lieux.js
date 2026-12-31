import { Router } from "express";
import { db, transaction, verrouiller } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { estAdmin, exigerAdmin } from "../lib/auth.js";
import { viderCache } from "../lib/cache.js";
import { echapperRegex, lireCoordonnee, lireId, lireTexte, lireUrl } from "../lib/validation.js";
import { listerAvis, publierAvis, retirerAvis } from "../services/avisService.js";
import { ficheLieu } from "../services/dashboardService.js";
import { rechercherLieux } from "../services/lieuService.js";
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
  // Informations pratiques, toutes facultatives.
  for (const [cle, libelle, max] of [["adresse", "Adresse", 200], ["horaires", "Horaires", 300], ["telephone", "Téléphone", 60], ["infosPratiques", "Informations pratiques", 500]]) {
    if (body[cle] !== undefined) champs[cle] = lireTexte(body[cle], libelle, { max, facultatif: true });
  }
  if (body.siteWeb !== undefined) champs.siteWeb = lireUrl(body.siteWeb, "Site web");
  if (body.photos !== undefined) champs.photos = lirePhotos(body.photos);
  return champs;
}

// Chaque photo garde son auteur et sa licence. Adresse : fichier de l'application ou site en https.
function lirePhotos(valeur) {
  if (!Array.isArray(valeur) || valeur.length > 6) throw new HttpError(400, "Photos : six au maximum.");
  return valeur.map(photo => {
    const url = typeof photo?.url === "string" && /^\/lieux\/[\w-]+\.webp$/.test(photo.url) ? photo.url : lireUrl(photo?.url, "Photo", { httpsSeul: true });
    if (!url) throw new HttpError(400, "Photo : adresse requise.");
    const texte = cle => lireTexte(photo[cle], "Crédit de la photo", { max: 120, facultatif: true });
    return { url, auteur: texte("auteur"), licence: texte("licence"), page: lireUrl(photo.page, "Page de la photo") };
  });
}

async function exigerCategorie(categorieId, session) {
  if (!await verrouiller("categories", categorieId, session)) throw new HttpError(404, "Catégorie introuvable.");
}

router.get("/recherche", asyncHandler(async (req, res) => res.json(await rechercherLieux(req.query))));

router.get("/", asyncHandler(async (req, res) => {
  const filtre = {};
  if (req.query.categorieId) filtre.categorieId = lireId(req.query.categorieId, "Catégorie");
  if (req.query.ville) filtre.ville = { $regex: `^${echapperRegex(req.query.ville)}$`, $options: "i" };
  if (req.query.recherche) filtre.nom = { $regex: echapperRegex(req.query.recherche), $options: "i" };
  res.json(await lieux().find(filtre, { projection: { verrou: 0 } }).sort({ ville: 1, nom: 1 }).toArray());
}));

router.get("/:id/fiche", asyncHandler(async (req, res) => res.json(await ficheLieu(req.params.id, estAdmin(req)))));

router.get("/:id/avis", asyncHandler(async (req, res) => {
  res.json(await listerAvis({ compte: req.compte, admin: estAdmin(req) }, req.query, req.params.id));
}));
router.put("/:id/avis", asyncHandler(async (req, res) => {
  await publierAvis(req.compte, req.params.id, req.body);
  res.status(204).end();
}));
router.delete("/:id/avis", asyncHandler(async (req, res) => {
  await retirerAvis(req.compte, req.params.id);
  res.status(204).end();
}));

// Tout ce qui suit modifie le catalogue.
router.use(exigerAdmin);

router.post("/", asyncHandler(async (req, res) => {
  const champs = lireChamps(req.body);
  const lieu = await transaction(async session => {
    await exigerCategorie(champs.categorieId, session);
    const document = { ...champs };
    await lieux().insertOne(document, { session });
    await enfiler(session, { typeEntite: "Lieu", entiteId: document._id });
    return document;
  });
  viderCache();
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
  viderCache();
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
    for (const nom of ["favoris", "avis", "signalements"]) await db.collection(nom).deleteMany({ lieuId: _id }, { session });
    await enfiler(session, { typeEntite: "Lieu", entiteId: _id, operation: "delete" });
  });
  viderCache();
  res.status(204).end();
}));

export default router;
