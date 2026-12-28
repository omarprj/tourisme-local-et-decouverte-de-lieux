// Cluster MongoDB complet sans Docker : 3 config servers, 2 shards x 3 membres, 1 mongos.
// Usage :  node infra/local/start-cluster.mjs            (arrêt : Ctrl+C)
// Variables : MONGO_BIN (dossier contenant mongod et mongos), MONGOS_PORT (27017),
//             MEMBER_PORT (27100), DATA_DIR (.mongo-data)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { MongoClient } = createRequire(path.join(racine, "backend/package.json"))("mongodb");

const bin = process.env.MONGO_BIN ?? "";
const data = path.resolve(process.env.DATA_DIR ?? path.join(racine, ".mongo-data"));
const mongosPort = Number(process.env.MONGOS_PORT ?? 27017);
const base = Number(process.env.MEMBER_PORT ?? 27100);
const exe = nom => (bin ? path.join(bin, nom) : nom);
const hote = port => `127.0.0.1:${port}`;

const groupes = [
  { nom: "cfgRS", ports: [base, base + 1, base + 2], role: "--configsvr" },
  { nom: "shard1RS", ports: [base + 10, base + 11, base + 12], role: "--shardsvr" },
  { nom: "shard2RS", ports: [base + 20, base + 21, base + 22], role: "--shardsvr" }
];

const processus = [];
let arretEnCours = false;
function lancer(nom, commande, args) {
  const journal = openSync(path.join(data, `${nom}.log`), "a");
  const enfant = spawn(exe(commande), args, { stdio: ["ignore", journal, journal] });
  enfant.on("error", erreur => arreter(`${commande} introuvable (${erreur.message}). Renseignez MONGO_BIN.`));
  enfant.on("exit", code => arreter(`${nom} s'est arrêté (code ${code}). Voir ${path.join(data, `${nom}.log`)}.`));
  processus.push(enfant);
}

function arreter(raison) {
  if (arretEnCours) return;
  arretEnCours = true;
  if (raison) console.error(raison);
  for (const enfant of processus) enfant.kill();
  process.exit(raison ? 1 : 0);
}
process.on("SIGINT", () => arreter());
process.on("SIGTERM", () => arreter());

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function admin(port, action) {
  const client = new MongoClient(`mongodb://${hote(port)}/?directConnection=true`, { serverSelectionTimeoutMS: 2000 });
  try {
    await client.connect();
    return await action(client.db("admin"));
  } finally {
    await client.close();
  }
}

async function attendre(description, test) {
  for (let essai = 0; essai < 90; essai++) {
    try {
      if (await test()) return;
    } catch {
      // le service n'est pas encore prêt
    }
    await pause(1000);
  }
  arreter(`Délai dépassé : ${description}.`);
}

mkdirSync(data, { recursive: true });
for (const groupe of groupes) {
  for (const port of groupe.ports) {
    const nom = `${groupe.nom}-${port}`;
    mkdirSync(path.join(data, nom), { recursive: true });
    lancer(nom, "mongod", [groupe.role, "--replSet", groupe.nom, "--port", String(port),
      "--bind_ip", "127.0.0.1", "--dbpath", path.join(data, nom),
      "--wiredTigerCacheSizeGB", "0.25", "--oplogSize", "128"]);
  }
}

for (const groupe of groupes) {
  await attendre(`démarrage de ${groupe.nom}`, () => admin(groupe.ports[0], db => db.command({ ping: 1 })));
  await admin(groupe.ports[0], async db => {
    try {
      await db.command({ replSetGetStatus: 1 });
    } catch {
      await db.command({
        replSetInitiate: {
          _id: groupe.nom,
          ...(groupe.nom === "cfgRS" ? { configsvr: true } : {}),
          members: groupe.ports.map((port, index) => ({ _id: index, host: hote(port) }))
        }
      });
    }
  });
  await attendre(`élection du primaire de ${groupe.nom}`, () => admin(groupe.ports[0], async db =>
    (await db.command({ replSetGetStatus: 1 })).members.some(m => m.stateStr === "PRIMARY")));
}

const [config, ...shards] = groupes;
lancer("mongos", "mongos", ["--configdb", `${config.nom}/${config.ports.map(hote).join(",")}`,
  "--port", String(mongosPort), "--bind_ip", "127.0.0.1"]);
await attendre("démarrage de mongos", () => admin(mongosPort, db => db.command({ ping: 1 })));

await admin(mongosPort, async db => {
  const connus = (await db.command({ listShards: 1 })).shards.map(shard => shard._id);
  for (const shard of shards) {
    if (!connus.includes(shard.nom)) {
      await db.command({ addShard: `${shard.nom}/${shard.ports.map(hote).join(",")}` });
    }
  }
  await db.command({ enableSharding: "g08_tourisme" });
  await db.command({ shardCollection: "g08_tourisme.visites", key: { visiteurId: "hashed" } });
});

console.log(`Cluster prêt : mongodb://${hote(mongosPort)}/g08_tourisme (2 shards, visites shardée).`);
