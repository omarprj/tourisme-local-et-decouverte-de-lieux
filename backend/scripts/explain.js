// Compare les requêtes métier sans et avec index, et montre la répartition par shard.
import "dotenv/config";
import { client, connectDb, db } from "../src/db.js";
import { comparerIndex } from "../src/services/supervisionService.js";
import { driver } from "../src/services/graph.js";

await connectDb();
try {
  const lignes = await comparerIndex();
  if (!lignes.length) throw new Error("Aucune visite : lancez d'abord npm run seed:large.");
  console.table(lignes);
  const shards = await db.collection("visites").aggregate([{ $collStats: { count: {} } }]).toArray();
  console.table(shards.map(s => ({ shard: s.shard, visites: s.count })));
} finally {
  await Promise.all([client.close(), driver.close()]);
}
