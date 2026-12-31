// Gestion des comptes, réservée à l'administrateur.
import { Router } from "express";
import { db } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { echapperRegex, lireBooleen, lireChoix, lireId, lirePagination, lireTexte, paginer } from "../lib/validation.js";
import { modifierCompte, supprimerCompte } from "../services/compteService.js";

const router = Router();
const utilisateurs = () => db.collection("utilisateurs");
const projection = { nom: 1, email: 1, role: 1, actif: 1, emailVerifie: 1, visiteurId: 1, dateCreation: 1, derniereConnexion: 1 };

async function cible(req) {
  const compte = await utilisateurs().findOne({ _id: lireId(req.params.id, "Compte") });
  if (!compte) throw new HttpError(404, "Compte introuvable.");
  if (compte._id.equals(req.compte._id)) throw new HttpError(409, "Modifiez votre propre compte depuis la page Mon profil.");
  return compte;
}

router.get("/", asyncHandler(async (req, res) => {
  const pagination = lirePagination(req.query);
  const texte = lireTexte(req.query.recherche, "Recherche", { max: 100, facultatif: true });
  const filtre = texte ? { $or: ["nom", "email"].map(champ => ({ [champ]: { $regex: echapperRegex(texte), $options: "i" } })) } : {};
  if (req.query.role) filtre.role = lireChoix(req.query.role, "Rôle", ["admin", "visiteur"]);
  const [liste, total] = await Promise.all([
    utilisateurs().find(filtre, { projection }).sort({ dateCreation: -1, _id: -1 }).skip((pagination.page - 1) * pagination.limite).limit(pagination.limite).toArray(),
    utilisateurs().countDocuments(filtre)
  ]);
  res.json(paginer(liste, total, pagination));
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  const champs = {};
  if (req.body?.role !== undefined) champs.role = lireChoix(req.body.role, "Rôle", ["admin", "visiteur"]);
  if (req.body?.actif !== undefined) champs.actif = lireBooleen(req.body.actif, "Actif");
  if (req.body?.emailVerifie !== undefined) champs.emailVerifie = lireBooleen(req.body.emailVerifie, "E-mail vérifié");
  if (!Object.keys(champs).length) throw new HttpError(400, "Aucune modification fournie.");
  const { motDePasse, ...compte } = await modifierCompte(await cible(req), champs);
  res.json(compte);
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  await supprimerCompte(await cible(req));
  res.status(204).end();
}));

export default router;
