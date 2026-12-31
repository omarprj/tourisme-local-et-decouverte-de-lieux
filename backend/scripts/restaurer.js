// Restaure une sauvegarde créée par sauvegarder.js, puis met en file la reconstruction du graphe.
// Usage : npm run restaurer -- dossier               (refuse une base qui contient déjà des données)
//         npm run restaurer -- dossier --remplacer   (EFFACE les données actuelles)
// Arrêtez l'API avant de lancer cette commande, puis redémarrez-la.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { BSON } from "mongodb";
import { client, connectDb, db } from "../src/db.js";
import { driver, viderGraphe } from "../src/services/graph.js";
import { enfilerToutLeGraphe } from "../src/services/syncQueue.js";

const { EJSON } = BSON;
const [dossier, option] = process.argv.slice(2);
if (!dossier) {
  console.error("Indiquez le dossier de la sauvegarde.");
  process.exit(1);
}
// Tout est vérifié avant la première écriture.
const manifeste = JSON.parse(await readFile(path.join(dossier, "manifeste.json"), "utf8"));
const contenu = {};
for (const [nom, attendu] of Object.entries(manifeste.collections)) {
  const brut = await readFile(path.join(dossier, `${nom}.jsonl.gz`));
  if (createHash("sha256").update(brut).digest("hex") !== attendu.sha256) throw new Error(`Fichier abîmé : ${nom}.jsonl.gz`);
  contenu[nom] = gunzipSync(brut).toString("utf8").split("\n").filter(Boolean).map(l => EJSON.parse(l, { relaxed: false }));
  if (contenu[nom].length !== attendu.documents) throw new Error(`Nombre de documents inattendu : ${nom}`);
}

await connectDb();
try {
  if (option !== "--remplacer" && await db.collection("lieux").estimatedDocumentCount()) {
    throw new Error("La base contient déjà des données. Ajoutez --remplacer pour les effacer et les remplacer.");
  }
  // deleteMany et non drop : les index et le sharding de « visites » sont conservés.
  for (const nom of ["sessions", "jetons", "sync", ...Object.keys(contenu)]) await db.collection(nom).deleteMany({});
  for (const [nom, documents] of Object.entries(contenu)) {
    for (let i = 0; i < documents.length; i += 1000) await db.collection(nom).insertMany(documents.slice(i, i + 1000), { ordered: false });
    console.log(`${nom} : ${documents.length} documents`);
  }
  await viderGraphe();
  console.log(`${await enfilerToutLeGraphe()} opérations mises en file : le graphe se reconstruit au démarrage de l'API.`);
} catch (erreur) {
  console.error(erreur.message);
  process.exitCode = 1;
} finally {
  await Promise.all([client.close(), driver.close()]);
}
