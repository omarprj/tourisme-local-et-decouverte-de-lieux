// Applique à Neo4j, dans l'ordre des versions, les opérations en attente.
// Chaque opération relit MongoDB (source de référence) : la rejouer ne change rien.
import { ObjectId } from "mongodb";
import { db } from "../db.js";
import { assurerContraintes, driver } from "./graph.js";

const trouver = (collection, id) => db.collection(collection).findOne({ _id: new ObjectId(id) });

async function preparer({ typeEntite, entiteId, operation, refs }) {
  const supprimer = operation === "delete";

  if (typeEntite === "Visiteur" || typeEntite === "Categorie") {
    const collection = typeEntite === "Visiteur" ? "visiteurs" : "categories";
    if (supprimer) return [[`MATCH (n:${typeEntite} {id: $id}) DETACH DELETE n`, { id: entiteId }]];
    const doc = await trouver(collection, entiteId);
    return doc ? [[`MERGE (n:${typeEntite} {id: $id}) SET n.nom = $nom`, { id: entiteId, nom: doc.nom }]] : [];
  }

  if (typeEntite === "Lieu") {
    if (supprimer) return [["MATCH (l:Lieu {id: $id}) DETACH DELETE l", { id: entiteId }]];
    const lieu = await trouver("lieux", entiteId);
    if (!lieu) return [];
    const categorie = await db.collection("categories").findOne({ _id: lieu.categorieId });
    return [
      ["MERGE (l:Lieu {id: $id}) SET l.nom = $nom, l.ville = $ville", { id: entiteId, nom: lieu.nom, ville: lieu.ville }],
      ["MATCH (:Lieu {id: $id})-[r:APPARTIENT_A]->() DELETE r", { id: entiteId }],
      [`MATCH (l:Lieu {id: $id})
        MERGE (c:Categorie {id: $categorieId}) SET c.nom = $categorieNom
        MERGE (l)-[:APPARTIENT_A]->(c)`,
      { id: entiteId, categorieId: String(lieu.categorieId), categorieNom: categorie?.nom ?? "" }]
    ];
  }

  if (typeEntite === "Proximite") {
    const ids = { a: refs.lieuAId, b: refs.lieuBId };
    if (supprimer) return [["MATCH (:Lieu {id: $a})-[r:PROCHE_DE]-(:Lieu {id: $b}) DELETE r", ids]];
    if (!await trouver("proximites", entiteId)) return [];
    return [["MATCH (a:Lieu {id: $a}), (b:Lieu {id: $b}) MERGE (a)-[:PROCHE_DE]->(b)", ids]];
  }

  if (typeEntite === "Visite") {
    const { visiteurId, lieuId } = refs;
    const filtre = { visiteurId: new ObjectId(visiteurId), lieuId: new ObjectId(lieuId) };
    const [[derniere], nombreVisites, visiteur, lieu] = await Promise.all([
      db.collection("visites").find(filtre).sort({ date: -1, _id: -1 }).limit(1).toArray(),
      db.collection("visites").countDocuments(filtre),
      trouver("visiteurs", visiteurId),
      trouver("lieux", lieuId)
    ]);
    if (!derniere || !visiteur || !lieu) {
      return [["MATCH (:Visiteur {id: $visiteurId})-[r:A_VISITE]->(:Lieu {id: $lieuId}) DELETE r", { visiteurId, lieuId }]];
    }
    return [[
      `MERGE (v:Visiteur {id: $visiteurId}) SET v.nom = $visiteurNom
       MERGE (l:Lieu {id: $lieuId}) SET l.nom = $lieuNom, l.ville = $lieuVille
       MERGE (v)-[r:A_VISITE]->(l)
       SET r.nombreVisites = toInteger($nombreVisites), r.dateDerniereVisite = date($date), r.note = toInteger($note)`,
      {
        visiteurId, lieuId, nombreVisites,
        visiteurNom: visiteur.nom, lieuNom: lieu.nom, lieuVille: lieu.ville,
        date: derniere.date.toISOString().slice(0, 10), note: derniere.note
      }
    ]];
  }

  throw new Error(`Type d'opération inconnu : ${typeEntite}`);
}

async function appliquer(operation) {
  const instructions = await preparer(operation);
  const session = driver.session();
  try {
    await session.executeWrite(async tx => {
      for (const [requete, parametres] of instructions) await tx.run(requete, parametres);
    });
  } finally {
    await session.close();
  }
}

let occupe = false;
let neo4jDisponible = true;

export async function traiterFile() {
  if (occupe) return;
  occupe = true;
  try {
    let lot;
    do {
      lot = await db.collection("sync")
        .find({ etat: { $in: ["pending", "error"] } })
        .sort({ version: 1 })
        .limit(200)
        .toArray();
      if (!lot.length) break;
      await assurerContraintes();
      for (const operation of lot) {
        try {
          await appliquer(operation);
        } catch (erreur) {
          // On s'arrête ici pour préserver l'ordre ; l'opération sera reprise.
          await db.collection("sync").updateOne(
            { _id: operation._id },
            { $set: { etat: "error", erreur: erreur.message, dateModification: new Date() }, $inc: { tentatives: 1 } }
          );
          throw erreur;
        }
        const maintenant = new Date();
        await db.collection("sync").updateOne(
          { _id: operation._id },
          { $set: { etat: "synced", dateModification: maintenant }, $unset: { erreur: "" } }
        );
        await db.collection("meta").updateOne(
          { _id: "synchronisation" }, { $set: { derniereReussite: maintenant } }, { upsert: true }
        );
      }
    } while (lot.length === 200);
    neo4jDisponible = true;
  } catch (erreur) {
    if (neo4jDisponible) console.error("Synchronisation Neo4j en échec, reprise automatique :", erreur.message);
    neo4jDisponible = false;
  } finally {
    occupe = false;
  }
}

export function demarrerWorker() {
  setInterval(traiterFile, 2000).unref();
}

export async function lireStatutSync() {
  const [enAttente, meta] = await Promise.all([
    db.collection("sync").countDocuments({ etat: { $in: ["pending", "error"] } }),
    db.collection("meta").findOne({ _id: "synchronisation" })
  ]);
  return { enAttente, derniereReussite: meta?.derniereReussite ?? null };
}
