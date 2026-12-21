import "dotenv/config";
import { connectDb, client } from "./db.js";
import { seedLargeDemo } from "./seed.js";

await connectDb();
try {
  const result = await seedLargeDemo();
  console.log("Jeu synthétique ajouté ou actualisé :", result);
} finally {
  await client.close();
}
