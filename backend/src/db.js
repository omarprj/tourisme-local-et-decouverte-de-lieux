import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI ?? "mongodb://localhost:27017/g08_tourisme";
export const client = new MongoClient(uri, {
  serverSelectionTimeoutMS: 5000
});

export let db;

export async function connectDb() {
  await client.connect();
  db = client.db("g08_tourisme");
  await Promise.all([
    db.collection("visiteurs").createIndex({ email: 1 }, { unique: true }),
    db.collection("categories").createIndex({ nom: 1 }, { unique: true }),
    db.collection("lieux").createIndex({ nom: 1, ville: 1 }),
    db.collection("lieux").createIndex({ categorieId: 1 }),
    db.collection("visites").createIndex({ visiteurId: 1, date: -1 }),
    db.collection("visites").createIndex({ lieuId: 1, note: -1 }),
    db.collection("visites").createIndex({ visiteurId: "hashed" }),
    db.collection("visites").createIndex({ visiteurId: 1, lieuId: 1, date: -1, _id: -1 }),
    db.collection("proximites").createIndex({ lieuAId: 1, lieuBId: 1 }, { unique: true }),
    db.collection("sync").createIndex({ status: 1, createdAt: 1 }),
    db.collection("sync").createIndex({ entiteId: 1, version: 1 })
  ]);
}
