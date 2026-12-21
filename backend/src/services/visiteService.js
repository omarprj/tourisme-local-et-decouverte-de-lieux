import { ObjectId } from "mongodb";
import { client, db } from "../db.js";
import { HttpError } from "../errors.js";

function lireId(id, nom) {
  if (!ObjectId.isValid(id)) {
    throw new HttpError(400, `${nom} invalide.`);
  }
  return new ObjectId(id);
}

function verifierDonnees(donnees) {
  if (!donnees || typeof donnees !== "object" || Array.isArray(donnees)) {
    throw new HttpError(400, "Le corps de la requête doit être un objet JSON.");
  }
}

function lireDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new HttpError(400, "La date de visite est invalide.");
  }
  if (date > new Date()) {
    throw new HttpError(400, "La date de visite ne peut pas être future.");
  }
  return date;
}

function lireNote(value) {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new HttpError(400, "La note doit être un entier compris entre 1 et 5.");
  }
  return value;
}

async function ajouterOperationSync(session, visiteurId, lieuId) {
  const version = await db.collection("sync").countDocuments({}, { session });
  await db.collection("sync").insertOne({
    typeEntite: "Visite",
    type: "visite.recalculer",
    entiteId: `${visiteurId.toString()}:${lieuId.toString()}`,
    operation: "upsert",
    version: version + 1,
    visiteurId: visiteurId.toString(),
    lieuId: lieuId.toString(),
    refs: { visiteurId: visiteurId.toString(), lieuId: lieuId.toString() },
    status: "pending",
    etat: "pending",
    dateModification: new Date(),
    createdAt: new Date()
  }, { session });
}

export async function listerVisites(visiteurId) {
  const filtre = visiteurId ? { visiteurId: lireId(visiteurId, "L’identifiant du visiteur") } : {};
  return db.collection("visites")
    .find(filtre)
    .sort({ date: -1, _id: -1 })
    .limit(200)
    .toArray();
}

export async function creerVisite(donnees) {
  verifierDonnees(donnees);
  const visiteurId = lireId(donnees.visiteurId, "L’identifiant du visiteur");
  const lieuId = lireId(donnees.lieuId, "L’identifiant du lieu");
  const date = lireDate(donnees.date);
  const note = lireNote(donnees.note);
  const session = client.startSession();
  let visite;

  try {
    await session.withTransaction(async () => {
      const [visiteur, lieu] = await Promise.all([
        db.collection("visiteurs").findOne({ _id: visiteurId }, { session }),
        db.collection("lieux").findOne({ _id: lieuId }, { session })
      ]);
      if (!visiteur || !lieu) {
        throw new HttpError(404, "Le visiteur ou le lieu indiqué n’existe pas.");
      }

      visite = { visiteurId, lieuId, date, note };
      const resultat = await db.collection("visites").insertOne(visite, { session });
      visite._id = resultat.insertedId;
      await ajouterOperationSync(session, visiteurId, lieuId);
    });
  } finally {
    await session.endSession();
  }
  return visite;
}

export async function modifierVisite(id, donnees) {
  verifierDonnees(donnees);
  if ("visiteurId" in donnees || "lieuId" in donnees) {
    throw new HttpError(400, "Le visiteur et le lieu d’une visite ne sont pas modifiables.");
  }
  const visiteId = lireId(id, "L’identifiant de la visite");
  const champs = Object.keys(donnees);
  if (champs.length === 0 || champs.some((champ) => !["date", "note"].includes(champ))) {
    throw new HttpError(400, "Seuls la date et la note peuvent être modifiées.");
  }

  const session = client.startSession();
  let visite;
  try {
    await session.withTransaction(async () => {
      const existante = await db.collection("visites").findOne({ _id: visiteId }, { session });
      if (!existante) {
        throw new HttpError(404, "Visite introuvable.");
      }

      const modification = {};
      if ("date" in donnees) modification.date = lireDate(donnees.date);
      if ("note" in donnees) modification.note = lireNote(donnees.note);
      await db.collection("visites").updateOne(
        { _id: visiteId },
        { $set: modification },
        { session }
      );
      await ajouterOperationSync(session, existante.visiteurId, existante.lieuId);
      visite = { ...existante, ...modification };
    });
  } finally {
    await session.endSession();
  }
  return visite;
}

export async function supprimerVisite(id) {
  const visiteId = lireId(id, "L’identifiant de la visite");
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const visite = await db.collection("visites").findOne({ _id: visiteId }, { session });
      if (!visite) {
        throw new HttpError(404, "Visite introuvable.");
      }
      await db.collection("visites").deleteOne({ _id: visiteId }, { session });
      await ajouterOperationSync(session, visite.visiteurId, visite.lieuId);
    });
  } finally {
    await session.endSession();
  }
}
