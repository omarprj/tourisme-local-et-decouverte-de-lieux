import "dotenv/config";
import { client, connectDb } from "../src/db.js";
import { seedDemo, seedLargeDemo } from "../src/seed.js";

await connectDb();
try {
  await seedDemo();
  console.log("Jeu synthétique chargé :", await seedLargeDemo());
  console.log("Le backend synchronise le graphe en arrière-plan.");
} finally {
  await client.close();
}
