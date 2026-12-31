// Avis : un commentaire par visiteur et par lieu. La note affichée est celle de sa dernière visite,
// pour qu'il n'existe jamais deux notes différentes. Il faut avoir visité le lieu pour en parler.
import { config } from "../config.js";
import { db, transaction, verrouiller } from "../db.js";
import { HttpError } from "../errors.js";
import { lireId, lirePagination, lireTexte, paginer } from "../lib/validation.js";
import { notifier } from "./notificationService.js";

const avis = () => db.collection("avis");
export const lireCommentaire = valeur => lireTexte(valeur, "Commentaire", { max: 1000 });

// « Salma Bennani » devient « Salma B. » pour les autres visiteurs.
export const nomPublic = nom => {
  const [prenom, ...reste] = String(nom ?? "Visiteur").trim().split(/\s+/);
  return reste.length ? `${prenom} ${reste.at(-1)[0].toUpperCase()}.` : prenom;
};

export function exigerProfil(compte) {
  if (!compte.visiteurId) throw new HttpError(409, "Votre compte n'a pas encore de profil de visiteur. Vérifiez votre adresse e-mail.");
  return compte.visiteurId;
}

export function exigerEmailVerifie(compte) {
  if (config.verificationRequise && !compte.emailVerifie) throw new HttpError(403, "Vérifiez votre adresse e-mail avant de publier.");
}

export async function enregistrerAvis(visiteurId, lieuId, commentaire, session) {
  if (!await verrouiller("lieux", lieuId, session)) throw new HttpError(404, "Lieu introuvable.");
  if (!await db.collection("visites").findOne({ visiteurId, lieuId }, { session })) {
    throw new HttpError(409, "Enregistrez d'abord votre visite de ce lieu.");
  }
  await avis().updateOne({ visiteurId, lieuId }, { $set: { commentaire, date: new Date() }, $setOnInsert: { masque: false } }, { upsert: true, session });
}

export const publierAvis = (compte, lieuId, donnees = {}) => {
  exigerEmailVerifie(compte);
  const visiteurId = exigerProfil(compte), id = lireId(lieuId, "Lieu"), commentaire = lireCommentaire(donnees.commentaire);
  return transaction(session => enregistrerAvis(visiteurId, id, commentaire, session));
};

export async function retirerAvis(compte, lieuId) {
  const { deletedCount } = await avis().deleteOne({ visiteurId: exigerProfil(compte), lieuId: lireId(lieuId, "Lieu") });
  if (!deletedCount) throw new HttpError(404, "Avis introuvable.");
}

// Les avis avec leur auteur, leur lieu et la note de la dernière visite.
async function completer(liste, { compte, admin }) {
  const [visiteurs, lieux, visites] = await Promise.all([
    db.collection("visiteurs").find({ _id: { $in: liste.map(a => a.visiteurId) } }, { projection: { nom: 1 } }).toArray(),
    db.collection("lieux").find({ _id: { $in: liste.map(a => a.lieuId) } }, { projection: { nom: 1, ville: 1 } }).toArray(),
    liste.length ? db.collection("visites").find({ $or: liste.map(a => ({ visiteurId: a.visiteurId, lieuId: a.lieuId })) }).sort({ date: -1, _id: -1 }).toArray() : []
  ]);
  const noms = new Map(visiteurs.map(v => [String(v._id), v.nom])), parLieu = new Map(lieux.map(l => [String(l._id), l]));
  return liste.map(a => {
    const lieu = parLieu.get(String(a.lieuId)), nom = noms.get(String(a.visiteurId));
    return {
      id: a._id, commentaire: a.commentaire, date: a.date, masque: a.masque, auteur: admin ? nom : nomPublic(nom),
      lieuId: a.lieuId, lieu: lieu?.nom, ville: lieu?.ville,
      note: visites.find(v => v.visiteurId.equals(a.visiteurId) && v.lieuId.equals(a.lieuId))?.note ?? null,
      leMien: Boolean(compte?.visiteurId?.equals(a.visiteurId))
    };
  });
}

export async function listerAvis(contexte, query, lieuId) {
  const pagination = lirePagination(query, 50);
  // Un avis masqué reste visible pour son auteur et pour l'administrateur.
  const visibles = contexte.admin ? {} : { $or: [{ masque: false }, ...(contexte.compte.visiteurId ? [{ visiteurId: contexte.compte.visiteurId }] : [])] };
  const filtre = { ...(lieuId && { lieuId: lireId(lieuId, "Lieu") }), ...visibles };
  const [liste, total] = await Promise.all([
    avis().find(filtre).sort({ date: -1, _id: -1 }).skip((pagination.page - 1) * pagination.limite).limit(pagination.limite).toArray(),
    avis().countDocuments(filtre)
  ]);
  return paginer(await completer(liste, contexte), total, pagination);
}

export async function modererAvis(id, masque) {
  await transaction(async session => {
    const a = await avis().findOneAndUpdate({ _id: lireId(id, "Avis") }, { $set: { masque } }, { session });
    if (!a) throw new HttpError(404, "Avis introuvable.");
    if (!masque || a.masque) return;
    // Une transaction n'accepte qu'une opération à la fois.
    const compte = await db.collection("utilisateurs").findOne({ visiteurId: a.visiteurId }, { session });
    const lieu = await db.collection("lieux").findOne({ _id: a.lieuId }, { session });
    await notifier(compte?._id, `Votre avis sur « ${lieu?.nom} » a été masqué par la modération.`, `lieu/${a.lieuId}`, session);
  });
}
