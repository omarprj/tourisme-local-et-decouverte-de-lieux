// Compare les requêtes métier sans et avec index, et montre la répartition par shard.
import { client, connectDb, db } from "../src/db.js";

await connectDb();
try {
  const visites = db.collection("visites");
  const [actif] = await visites.aggregate([
    { $group: { _id: "$visiteurId", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }
  ]).toArray();
  if (!actif) throw new Error("Aucune visite : lancez d'abord npm run seed:large.");
  const exemple = await visites.findOne({ visiteurId: actif._id });
  const cas = [
    ["Historique d'un visiteur", { visiteurId: exemple.visiteurId }, { date: -1 }, { visiteurId: 1, date: -1 }],
    ["Notes d'un lieu", { lieuId: exemple.lieuId }, { note: -1 }, { lieuId: 1, note: -1 }]
  ];
  const lignes = [];
  for (const [requete, filtre, tri, index] of cas) {
    // $natural force le parcours complet : c'est la mesure « avant indexation ».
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
  console.table(lignes);
  const shards = await visites.aggregate([{ $collStats: { count: {} } }]).toArray();
  console.table(shards.map(s => ({ shard: s.shard, visites: s.count })));
} finally {
  await client.close();
}
