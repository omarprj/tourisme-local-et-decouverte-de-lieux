// Applique à Neo4j, dans l'ordre des versions, les opérations en attente (motif « outbox »).
// Chaque opération recopie l'état actuel de MongoDB, source de référence : elle est idempotente,
// et la rejouer, la fusionner avec une autre ou la reprendre plus tard donne le même graphe.
import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { db } from "../db.js";
import { journal } from "../lib/journal.js";
import { assurerContraintes, driver } from "./graph.js";

export const ESSAIS_MAX = 6;
const TAILLE_LOT = 200;
const BAIL = 30e3;
const instance = randomUUID();

const trouver = (collection, id) => db.collection(collection).findOne({ _id: new ObjectId(id) });
const COLLECTIONS = { Visiteur: "visiteurs", Categorie: "categories" };

async function preparer({ typeEntite, entiteId, refs }) {
  if (COLLECTIONS[typeEntite]) {
    const doc = await trouver(COLLECTIONS[typeEntite], entiteId);
    if (!doc) return [[`MATCH (n:${typeEntite} {id: $id}) DETACH DELETE n`, { id: entiteId }]];
    return [[`MERGE (n:${typeEntite} {id: $id}) SET n.nom = $nom`, { id: entiteId, nom: doc.nom }]];
  }

  if (typeEntite === "Lieu") {
    const lieu = await trouver("lieux", entiteId);
    if (!lieu) return [["MATCH (l:Lieu {id: $id}) DETACH DELETE l", { id: entiteId }]];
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
    // La paire est relue (et non l'identifiant) : une suppression rejouée après un nouvel ajout ne l'efface pas.
    const existe = await db.collection("proximites").findOne({ lieuAId: new ObjectId(ids.a), lieuBId: new ObjectId(ids.b) });
    if (!existe) return [["MATCH (:Lieu {id: $a})-[r:PROCHE_DE]-(:Lieu {id: $b}) DELETE r", ids]];
    return [["MERGE (a:Lieu {id: $a}) MERGE (b:Lieu {id: $b}) MERGE (a)-[:PROCHE_DE]->(b)", ids]];
  }

  if (typeEntite === "Visite") {
    const { visiteurId, lieuId } = refs;
    const filtre = { visiteurId: new ObjectId(visiteurId), lieuId: new ObjectId(lieuId) };
    const [[derniere], nombreVisites] = await Promise.all([
      db.collection("visites").find(filtre).sort({ date: -1, _id: -1 }).limit(1).toArray(),
      db.collection("visites").countDocuments(filtre)
    ]);
    if (!derniere) {
      return [["MATCH (:Visiteur {id: $visiteurId})-[r:A_VISITE]->(:Lieu {id: $lieuId}) DELETE r", { visiteurId, lieuId }]];
    }
    return [[
      `MERGE (v:Visiteur {id: $visiteurId})
       MERGE (l:Lieu {id: $lieuId})
       MERGE (v)-[r:A_VISITE]->(l)
       SET r.nombreVisites = toInteger($nombreVisites), r.dateDerniereVisite = date($date), r.note = toInteger($note)`,
      { visiteurId, lieuId, nombreVisites, date: derniere.date.toISOString().slice(0, 10), note: derniere.note }
    ]];
  }

  if (typeEntite === "Favori") {
    const { visiteurId, lieuId } = refs;
    const favori = await db.collection("favoris").findOne({ visiteurId: new ObjectId(visiteurId), lieuId: new ObjectId(lieuId) });
    if (!favori) return [["MATCH (:Visiteur {id: $visiteurId})-[r:A_FAVORI]->(:Lieu {id: $lieuId}) DELETE r", { visiteurId, lieuId }]];
    return [["MERGE (v:Visiteur {id: $visiteurId}) MERGE (l:Lieu {id: $lieuId}) MERGE (v)-[:A_FAVORI]->(l)", { visiteurId, lieuId }]];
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

// Neo4j arrêté, injoignable ou mot de passe refusé : l'opération n'y est pour rien, on ne compte pas d'essai.
export const estPanne = erreur => ["ServiceUnavailable", "SessionExpired"].includes(erreur.code) ||
  /^Neo\.ClientError\.Security|^Neo\.TransientError\.General|DatabaseUnavailable/.test(erreur.code ?? "") ||
  /acquisition timed out/i.test(erreur.message) || erreur.name?.startsWith("Mongo");

// 2 s, 4 s, 8 s… plafonné à 5 minutes.
export const delaiAvantEssai = tentatives => Math.min(300, 2 ** tentatives) * 1000;

// Une même entité modifiée plusieurs fois dans un lot n'est recopiée qu'une fois, à sa première position.
export function fusionner(lot) {
  const uniques = new Map();
  for (const operation of lot) {
    const cle = `${operation.typeEntite}|${operation.typeEntite === "Proximite" ? `${operation.refs.lieuAId}:${operation.refs.lieuBId}` : operation.entiteId}`;
    if (uniques.has(cle)) uniques.get(cle).ids.push(operation._id);
    else uniques.set(cle, { operation, ids: [operation._id] });
  }
  return [...uniques.values()];
}

// Une seule instance de l'API traite la file à la fois. Le bail expire seul si elle s'arrête brutalement.
async function prendreBail() {
  const maintenant = Date.now();
  try {
    await db.collection("meta").updateOne(
      { _id: "bail-sync", $or: [{ instance }, { expire: { $lt: new Date(maintenant) } }] },
      { $set: { instance, expire: new Date(maintenant + BAIL) } },
      { upsert: true }
    );
    return true;
  } catch (erreur) {
    if (erreur.code === 11000) return false;
    throw erreur;
  }
}

export const libererBail = () => db.collection("meta").deleteOne({ _id: "bail-sync", instance });

let occupe = false;
let panne = null;

async function traiterLot() {
  const lot = await db.collection("sync")
    .find({ etat: { $in: ["pending", "error"] }, $or: [{ prochainEssai: null }, { prochainEssai: { $lte: new Date() } }] })
    .sort({ version: 1 }).limit(TAILLE_LOT).toArray();
  if (!lot.length) return 0;
  await assurerContraintes();
  let bail = Date.now();
  let faites = [];
  const valider = async () => {
    if (!faites.length) return;
    const maintenant = new Date();
    await db.collection("sync").updateMany({ _id: { $in: faites } }, {
      $set: { etat: "synced", dateModification: maintenant, dateSync: maintenant }, $unset: { erreur: "", prochainEssai: "" }
    });
    await db.collection("meta").updateOne({ _id: "synchronisation" }, { $set: { derniereReussite: maintenant } }, { upsert: true });
    faites = [];
  };
  try {
    for (const { operation, ids } of fusionner(lot)) {
      if (Date.now() - bail > BAIL / 3) {
        if (!await prendreBail()) return 0;
        bail = Date.now();
      }
      try {
        await appliquer(operation);
        faites.push(...ids);
        if (faites.length >= 25) await valider();
      } catch (erreur) {
        if (estPanne(erreur)) throw erreur;
        // Opération fautive : elle attend son prochain essai sans bloquer les suivantes.
        const tentatives = (operation.tentatives ?? 0) + 1;
        const abandon = tentatives >= ESSAIS_MAX;
        await db.collection("sync").updateMany({ _id: { $in: ids } }, {
          $set: {
            etat: abandon ? "echec" : "error", erreur: erreur.message.slice(0, 500), dateModification: new Date(),
            tentatives, prochainEssai: abandon ? null : new Date(Date.now() + delaiAvantEssai(tentatives))
          }
        });
        journal.alerte(abandon ? "Opération de synchronisation abandonnée." : "Opération de synchronisation à reprendre.",
          { erreur, type: operation.typeEntite, version: operation.version, tentatives });
      }
    }
  } finally {
    // Rejouer une opération est sans effet : perdre cette validation ne casserait rien.
    await valider();
  }
  return lot.length;
}

export async function traiterFile() {
  if (occupe) return;
  occupe = true;
  try {
    if (!await prendreBail()) return;
    while (await traiterLot() === TAILLE_LOT);
    if (panne) journal.info("Synchronisation Neo4j rétablie.");
    panne = null;
  } catch (erreur) {
    if (!panne) journal.alerte("Neo4j injoignable, reprise automatique.", { erreur });
    panne = { message: erreur.message, depuis: panne?.depuis ?? new Date() };
  } finally {
    occupe = false;
  }
}

let minuterie;
export function demarrerWorker() {
  minuterie = setInterval(traiterFile, 2000);
  minuterie.unref();
}
export async function arreterWorker() {
  clearInterval(minuterie);
  await libererBail().catch(() => {});
}

export async function lireStatutSync() {
  const [enAttente, meta] = await Promise.all([
    db.collection("sync").countDocuments({ etat: { $in: ["pending", "error"] } }),
    db.collection("meta").findOne({ _id: "synchronisation" })
  ]);
  return { enAttente, derniereReussite: meta?.derniereReussite ?? null };
}

// Détail pour la page Supervision et les métriques.
export async function detailSync() {
  const sync = db.collection("sync");
  const [parEtat, plusAncienne, erreurs, statut] = await Promise.all([
    sync.aggregate([{ $group: { _id: "$etat", total: { $sum: 1 } } }]).toArray(),
    sync.findOne({ etat: { $in: ["pending", "error"] } }, { sort: { version: 1 }, projection: { dateModification: 1 } }),
    sync.find({ etat: { $in: ["error", "echec"] } }, { projection: { typeEntite: 1, operation: 1, version: 1, etat: 1, erreur: 1, tentatives: 1, prochainEssai: 1 } })
      .sort({ version: 1 }).limit(20).toArray(),
    lireStatutSync()
  ]);
  const total = etat => parEtat.find(x => x._id === etat)?.total ?? 0;
  return {
    ...statut, aReprendre: total("error"), echecs: total("echec"), reussies7Jours: total("synced"),
    retardSecondes: plusAncienne ? Math.max(0, Math.round((Date.now() - plusAncienne.dateModification) / 1000)) : 0,
    panne, derniereErreur: panne?.message ?? erreurs[0]?.erreur ?? null, erreurs, essaisMax: ESSAIS_MAX
  };
}

// Relance les opérations abandonnées, une fois leur cause corrigée.
export async function relancerEchecs() {
  const { modifiedCount } = await db.collection("sync").updateMany(
    { etat: { $in: ["echec", "error"] } },
    { $set: { etat: "pending", tentatives: 0, dateModification: new Date() }, $unset: { prochainEssai: "", erreur: "" } }
  );
  return modifiedCount;
}
