import "dotenv/config";
import { connectDb, client } from "./db.js";
import { seedDemo } from "./seed.js";

await connectDb();
await seedDemo();
console.log("Jeu de données de démonstration initialisé.");
await client.close();
