// État de la plateforme : cluster MongoDB, file de synchronisation et cohérence avec le graphe.
import { db } from "../db.js";
import { driver } from "./graph.js";
import { lireStatutSync } from "./outboxWorker.js";

async function cluster() {
  const [{ shards }, repartition] = await Promise.all([
    db.admin().command({ listShards: 1 }),
    db.collection("visites").aggregate([{ $collStats: { count: {} } }]).toArray()
  ]);
  return shards.map(shard => ({
    nom: shard._id,
    membres: shard.host.split("/").pop().split(",").length,
    visites: repartition.find(r => r.shard === shard._id)?.count ?? 0
  }));
}

async function attendu() {
  const compter = nom => db.collection(nom).countDocuments();
  const [couples] = await db.collection("visites").aggregate([
    { $group: { _id: { v: "$visiteurId", l: "$lieuId" } } },
    { $count: "n" }
  ]).toArray();
  const [visiteurs, lieux, categories, proximites] = await Promise.all(
    ["visiteurs", "lieux", "categories", "proximites"].map(compter)
  );
  return { Visiteur: visiteurs, Lieu: lieux, Categorie: categories, A_VISITE: couples?.n ?? 0, APPARTIENT_A: lieux, PROCHE_DE: proximites };
}

async function graphe() {
  const { records } = await driver.executeQuery(
    `MATCH (n) UNWIND labels(n) AS type RETURN type, count(*) AS total
     UNION ALL MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS total`,
    {}, { routing: "READ" }
  );
  return Object.fromEntries(records.map(r => [r.get("type"), r.get("total")]));
}

export async function etatPlateforme() {
  const [shards, mongo, sync, erreur, neo4j] = await Promise.all([
    cluster(),
    attendu(),
    lireStatutSync(),
    db.collection("sync").findOne({ etat: "error" }, { sort: { version: 1 } }),
    graphe().catch(() => null)
  ]);
  return {
    shards,
    sync: { ...sync, derniereErreur: erreur?.erreur ?? null },
    neo4jDisponible: neo4j !== null,
    coherence: Object.entries(mongo).map(([element, valeur]) => ({
      element, mongodb: valeur, neo4j: neo4j ? neo4j[element] ?? 0 : null
    }))
  };
}

// Compare les requêtes métier sans index ($natural) puis avec l'index dédié.
export async function comparerIndex() {
  const visites = db.collection("visites");
  const [actif] = await visites.aggregate([
    { $group: { _id: "$visiteurId", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }
  ]).toArray();
  if (!actif) return [];
  const exemple = await visites.findOne({ visiteurId: actif._id });
  const cas = [
    ["Historique d'un visiteur", { visiteurId: exemple.visiteurId }, { date: -1 }, { visiteurId: 1, date: -1 }],
    ["Notes d'un lieu", { lieuId: exemple.lieuId }, { note: -1 }, { lieuId: 1, note: -1 }]
  ];
  const lignes = [];
  for (const [requete, filtre, tri, index] of cas) {
    for (const [etat, hint] of [["sans index", { $natural: 1 }], ["avec index", index]]) {
      const plan = await visites.find(filtre).sort(tri).hint(hint).explain("executionStats");
      const stats = plan.executionStats;
      lignes.push({
        requete, etat, resultats: stats.nReturned, documentsExamines: stats.totalDocsExamined,
        clesExaminees: stats.totalKeysExamined, ms: stats.executionTimeMillis,
        shardsInterroges: plan.queryPlanner.winningPlan.shards?.length ?? 1
      });
    }
  }
  return lignes;
}
