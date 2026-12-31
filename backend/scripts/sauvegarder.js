// Sauvegarde de MongoDB : un fichier compressé par collection, lus au même instant (session « snapshot »).
// Neo4j n'est pas sauvegardé : il se reconstruit depuis MongoDB.
// Usage : npm run sauvegarder [-- dossier]
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { BSON } from "mongodb";
import { client, connectDb, db } from "../src/db.js";

const { EJSON } = BSON;
// Les sessions et les jetons ne survivent pas à une restauration ; la file de synchronisation est recréée.
export const COLLECTIONS = ["utilisateurs", "visiteurs", "categories", "lieux", "visites", "proximites", "favoris", "avis", "signalements", "notifications", "meta"];

const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const dossier = path.resolve(process.argv[2] ?? path.join("sauvegardes", horodatage));
await connectDb();
const session = client.startSession({ snapshot: true });
try {
  await mkdir(dossier, { recursive: true, mode: 0o700 });
  const manifeste = { version: 1, date: new Date().toISOString(), base: "g08_tourisme", collections: {} };
  for (const nom of COLLECTIONS) {
    let total = 0;
    const fichier = path.join(dossier, `${nom}.jsonl.gz`);
    const lignes = async function* () {
      for await (const doc of db.collection(nom).find({}, { session })) {
        total++;
        yield `${EJSON.stringify(doc, { relaxed: false })}\n`;
      }
    };
    await pipeline(Readable.from(lignes()), createGzip(), createWriteStream(fichier, { mode: 0o600 }));
    manifeste.collections[nom] = { documents: total, sha256: createHash("sha256").update(await readFile(fichier)).digest("hex") };
  }
  await writeFile(path.join(dossier, "manifeste.json"), JSON.stringify(manifeste, null, 2), { mode: 0o600 });
  console.table(Object.fromEntries(Object.entries(manifeste.collections).map(([nom, x]) => [nom, x.documents])));
  console.log(`Sauvegarde terminée : ${dossier}\nElle contient des données personnelles : gardez-la dans un endroit protégé.`);
} finally {
  await session.endSession();
  await client.close();
}
