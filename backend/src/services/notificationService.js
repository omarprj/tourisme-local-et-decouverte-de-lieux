import { db } from "../db.js";

const inserer = (comptes, texte, lien, session) => comptes.length
  ? db.collection("notifications").insertMany(comptes.map(compteId => ({ compteId, texte, lien, lu: false, date: new Date() })), { session })
  : null;

export const notifier = (compteId, texte, lien, session) => inserer(compteId ? [compteId] : [], texte, lien, session);

export async function notifierAdministrateurs(texte, lien, session) {
  const admins = await db.collection("utilisateurs").find({ role: "admin", actif: { $ne: false } }, { projection: { _id: 1 }, session }).toArray();
  await inserer(admins.map(a => a._id), texte, lien, session);
}

export async function listerNotifications(compteId) {
  const [elements, nonLues] = await Promise.all([
    db.collection("notifications").find({ compteId }, { projection: { compteId: 0 } }).sort({ date: -1 }).limit(30).toArray(),
    db.collection("notifications").countDocuments({ compteId, lu: false })
  ]);
  return { elements, nonLues };
}

export const toutLire = compteId => db.collection("notifications").updateMany({ compteId, lu: false }, { $set: { lu: true } });
