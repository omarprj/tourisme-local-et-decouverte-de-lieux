import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI ?? "mongodb://localhost:27017/g08_tourisme";
export const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });

export let db;

export async function connectDb() {
  await client.connect();
  db = client.db("g08_tourisme");
  await Promise.all([
    db.collection("utilisateurs").createIndex({ email: 1 }, { unique: true }),
    db.collection("visiteurs").createIndex({ email: 1 }, { unique: true }),
    db.collection("categories").createIndex({ nom: 1 }, { unique: true }),
    db.collection("lieux").createIndex({ ville: 1, nom: 1 }),
    db.collection("lieux").createIndex({ categorieId: 1 }),
    // Index métier demandés par le cahier des charges.
    db.collection("visites").createIndex({ visiteurId: 1, date: -1 }),
    db.collection("visites").createIndex({ lieuId: 1, note: -1 }),
    // Index de la clé de sharding.
    db.collection("visites").createIndex({ visiteurId: "hashed" }),
    db.collection("proximites").createIndex({ lieuAId: 1, lieuBId: 1 }, { unique: true }),
    db.collection("proximites").createIndex({ lieuBId: 1 }),
    db.collection("sync").createIndex({ etat: 1, version: 1 })
  ]);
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
