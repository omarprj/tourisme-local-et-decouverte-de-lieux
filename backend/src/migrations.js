// Mises à jour d'une base créée par une version précédente. Chacune ne s'applique qu'une fois et n'écrase aucune saisie.
import { readFile } from "node:fs/promises";
import { db } from "./db.js";
import { journal } from "./lib/journal.js";

const PRATIQUES = ["photos", "adresse", "horaires", "telephone", "siteWeb", "infosPratiques", "sourceInfos"];

const MIGRATIONS = {
  // Les anciens comptes « membre » deviennent « visiteur » ; les droits d'écriture passent à l'administrateur.
  "roles-visiteur": () => db.collection("utilisateurs").updateMany({ role: "membre" }, { $set: { role: "visiteur", actif: true } }),
  // Photos et informations pratiques des lieux de démonstration, reconnus par leur nom et leur ville.
  "infos-pratiques-1": async () => {
    const catalogue = JSON.parse(await readFile(new URL("./data/lieux.json", import.meta.url), "utf8"));
    const operations = catalogue.flatMap(lieu => PRATIQUES.filter(cle => lieu[cle] !== undefined).map(cle => ({
      updateOne: { filter: { nom: lieu.nom, ville: lieu.ville, [cle]: { $exists: false } }, update: { $set: { [cle]: lieu[cle] } } }
    })));
    if (operations.length) await db.collection("lieux").bulkWrite(operations, { ordered: false });
  }
};

export async function migrer() {
  const faites = new Set((await db.collection("meta").findOne({ _id: "migrations" }))?.faites ?? []);
  for (const [nom, appliquer] of Object.entries(MIGRATIONS)) {
    if (faites.has(nom)) continue;
    await appliquer();
    await db.collection("meta").updateOne({ _id: "migrations" }, { $addToSet: { faites: nom } }, { upsert: true });
    journal.info("Migration appliquée.", { nom });
  }
}
