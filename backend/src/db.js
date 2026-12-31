import { MongoClient } from "mongodb";
import { config } from "./config.js";

export const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10000 });

export let db;

const JOUR = 86400;
const INDEX = [
  ["utilisateurs", { email: 1 }, { unique: true }],
  ["utilisateurs", { visiteurId: 1 }],
  // Sessions et jetons expirés : supprimés automatiquement par MongoDB (index TTL).
  ["sessions", { empreinte: 1 }],
  ["sessions", { precedente: 1 }],
  ["sessions", { compteId: 1 }],
  ["sessions", { expire: 1 }, { expireAfterSeconds: 0 }],
  ["jetons", { empreinte: 1 }, { unique: true }],
  ["jetons", { compteId: 1, type: 1 }],
  ["jetons", { expire: 1 }, { expireAfterSeconds: 0 }],
  ["visiteurs", { email: 1 }, { unique: true }],
  ["categories", { nom: 1 }, { unique: true }],
  ["lieux", { ville: 1, nom: 1 }],
  ["lieux", { categorieId: 1 }],
  // Index métier demandés par le cahier des charges.
  ["visites", { visiteurId: 1, date: -1 }],
  ["visites", { lieuId: 1, note: -1 }],
  // Statistiques par période et tri des dernières visites.
  ["visites", { date: -1 }],
  // Index de la clé de sharding.
  ["visites", { visiteurId: "hashed" }],
  ["proximites", { lieuAId: 1, lieuBId: 1 }, { unique: true }],
  ["proximites", { lieuBId: 1 }],
  ["favoris", { visiteurId: 1, lieuId: 1 }, { unique: true }],
  ["favoris", { lieuId: 1 }],
  ["avis", { visiteurId: 1, lieuId: 1 }, { unique: true }],
  ["avis", { lieuId: 1, date: -1 }],
  ["signalements", { statut: 1, date: -1 }],
  ["signalements", { lieuId: 1 }],
  ["notifications", { compteId: 1, date: -1 }],
  ["notifications", { date: 1 }, { expireAfterSeconds: 90 * JOUR }],
  ["sync", { etat: 1, version: 1 }],
  ["sync", { dateSync: 1 }, { expireAfterSeconds: 7 * JOUR }]
];

export async function connectDb() {
  await client.connect();
  db = client.db("g08_tourisme");
  await Promise.all(INDEX.map(([collection, cles, options]) => db.collection(collection).createIndex(cles, options)));
  // Ces collections sont utilisées dans des transactions : on les crée à l'avance.
  for (const nom of ["compteurs", "meta"]) {
    await db.createCollection(nom).catch(erreur => {
      if (erreur.codeName !== "NamespaceExists") throw erreur;
    });
  }
}

export async function transaction(travail) {
  const session = client.startSession();
  try {
    return await session.withTransaction(() => travail(session));
  } finally {
    await session.endSession();
  }
}

// Lit un document référencé et le marque : une suppression concurrente provoque
// alors un conflit d'écriture au lieu de laisser une référence orpheline.
export function verrouiller(collection, _id, session) {
  return db.collection(collection).findOneAndUpdate(
    { _id },
    { $inc: { verrou: 1 } },
    { session, returnDocument: "after" }
  );
}
