// Reconstruit Neo4j à partir de MongoDB (sans doublons : écritures par MERGE).
import "dotenv/config";
import { client, connectDb } from "../src/db.js";
import { enfilerToutLeGraphe } from "../src/services/syncQueue.js";

await connectDb();
try {
  console.log(`${await enfilerToutLeGraphe()} opérations mises en file pour le backend.`);
} finally {
  await client.close();
}
