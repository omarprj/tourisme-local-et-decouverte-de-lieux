import neo4j from "neo4j-driver";
import { ObjectId } from "mongodb";
import { db } from "../db.js";

const driver = neo4j.driver(
  process.env.NEO4J_URI ?? "bolt://host.docker.internal:7687",
  neo4j.auth.basic(
    process.env.NEO4J_USER ?? "neo4j",
    process.env.NEO4J_PASSWORD ?? "neo4j-local-only"
  ),
  { maxConnectionLifetime: 30 * 60 * 1000 }
);

let actif = false;
let contraintesCreees = false;
let derniereSynchronisation = null;

async function assurerContraintes() {
  if (contraintesCreees) return;
  for (const label of ["Visiteur", "Lieu", "Categorie"]) {
    await driver.executeQuery(
      `CREATE CONSTRAINT ${label.toLowerCase()}_id_unique IF NOT EXISTS
       FOR (n:${label}) REQUIRE n.id IS UNIQUE`,
      {},
      { database: "neo4j" }
    );
  }
  contraintesCreees = true;
}

async function enSession(ecriture) {
  const session = driver.session();
  try {
    await session.executeWrite(ecriture);
  } finally {
    await session.close();
  }
}

async function traiterOperation(operation) {
  await assurerContraintes();
  const type = operation.typeEntite;
  const id = operation.entiteId;
  if (type === "Visite" || operation.type === "visite.recalculer") {
    const visiteurId = operation.visiteurId ?? operation.refs?.visiteurId;
    const lieuId = operation.lieuId ?? operation.refs?.lieuId;
    if (!visiteurId || !lieuId) throw new Error("Références de visite absentes.");
    const filtre = {
      visiteurId: new ObjectId(visiteurId),
      lieuId: new ObjectId(lieuId)
    };
    const [visites, visiteur, lieu] = await Promise.all([
      db.collection("visites").find(filtre).sort({ date: -1, _id: -1 }).limit(1).toArray(),
      db.collection("visiteurs").findOne({ _id: filtre.visiteurId }),
      db.collection("lieux").findOne({ _id: filtre.lieuId })
    ]);
    await enSession(async transaction => {
      await transaction.run(
        `MATCH (v:Visiteur {id: $visiteurId})-[r:A_VISITE]->(l:Lieu {id: $lieuId}) DELETE r`,
        { visiteurId, lieuId }
      );
      if (!visites.length || !visiteur || !lieu) return;
      await transaction.run(
        `MERGE (v:Visiteur {id: $visiteurId}) SET v.nom = $visiteurNom
         MERGE (l:Lieu {id: $lieuId}) SET l.nom = $lieuNom, l.ville = $lieuVille
         MERGE (v)-[r:A_VISITE]->(l)
         SET r.nombreVisites = $nombreVisites, r.dateDerniereVisite = datetime($date), r.note = $note`,
        {
          visiteurId,
          lieuId,
          visiteurNom: visiteur.nom,
          lieuNom: lieu.nom,
          lieuVille: lieu.ville,
          nombreVisites: await db.collection("visites").countDocuments(filtre),
          date: visites[0].date.toISOString(),
          note: visites[0].note
        }
      );
    });
  } else if (type === "Visiteur") {
    await enSession(async transaction => {
      if (operation.operation === "delete") {
        await transaction.run(`MATCH (v:Visiteur {id: $id}) DETACH DELETE v`, { id });
      } else {
        const visiteur = await db.collection("visiteurs").findOne({ _id: new ObjectId(id) });
        if (visiteur) await transaction.run(
          `MERGE (v:Visiteur {id: $id}) SET v.nom = $nom`,
          { id, nom: visiteur.nom }
        );
      }
    });
  } else if (type === "Categorie") {
    await enSession(async transaction => {
      if (operation.operation === "delete") {
        await transaction.run(`MATCH (c:Categorie {id: $id}) DETACH DELETE c`, { id });
      } else {
        const categorie = await db.collection("categories").findOne({ _id: new ObjectId(id) });
        if (categorie) await transaction.run(
          `MERGE (c:Categorie {id: $id}) SET c.nom = $nom`,
          { id, nom: categorie.nom }
        );
      }
    });
  } else if (type === "Lieu") {
    await enSession(async transaction => {
      if (operation.operation === "delete") {
        await transaction.run(`MATCH (l:Lieu {id: $id}) DETACH DELETE l`, { id });
      } else {
        const lieu = await db.collection("lieux").findOne({ _id: new ObjectId(id) });
        if (lieu) {
          const categorie = await db.collection("categories").findOne({ _id: lieu.categorieId });
          await transaction.run(
            `MERGE (l:Lieu {id: $id}) SET l.nom = $nom, l.ville = $ville
             WITH l
             OPTIONAL MATCH (l)-[r:APPARTIENT_A]->(:Categorie)
             DELETE r
             WITH l
             MERGE (c:Categorie {id: $categorieId}) SET c.nom = $categorieNom
             MERGE (l)-[:APPARTIENT_A]->(c)`,
            { id, nom: lieu.nom, ville: lieu.ville, categorieId: lieu.categorieId.toString(), categorieNom: categorie?.nom ?? "" }
          );
        }
      }
    });
  } else if (type === "Proximite") {
    await enSession(async transaction => {
      const refs = operation.refs ?? {};
      if (refs.lieuAId && refs.lieuBId) {
        if (operation.operation === "delete") {
          await transaction.run(
            `MATCH (a:Lieu {id: $a})-[r:PROCHE_DE]-(b:Lieu {id: $b}) DELETE r`,
            { a: refs.lieuAId, b: refs.lieuBId }
          );
        } else {
          await transaction.run(
            `MERGE (a:Lieu {id: $a}) MERGE (b:Lieu {id: $b})
             MERGE (a)-[:PROCHE_DE]->(b)`,
            { a: refs.lieuAId, b: refs.lieuBId }
          );
        }
      }
    });
  } else {
    throw new Error(`Type d’opération inconnu : ${type}`);
  }
}

async function traiterFile() {
  if (actif) return;
  actif = true;
  try {
    for (let index = 0; index < 25; index++) {
      const operation = await db.collection("sync")
        .find({ status: { $ne: "synced" } })
        .sort({ version: 1, createdAt: 1, _id: 1 })
        .limit(1)
        .next();
      if (!operation) break;
      if (operation.status === "error" && operation.retryAt > new Date()) break;
      try {
        await traiterOperation(operation);
        const now = new Date();
        await db.collection("sync").updateOne(
          { _id: operation._id },
          { $set: { status: "synced", etat: "synced", syncedAt: now, dateModification: now }, $unset: { retryAt: "", erreur: "" } }
        );
        derniereSynchronisation = now;
      } catch (erreur) {
        const now = new Date();
        await db.collection("sync").updateOne(
          { _id: operation._id },
          {
            $set: {
              status: "error",
              etat: "error",
              dateModification: now,
              retryAt: new Date(now.getTime() + 30000),
              erreur: erreur.message
            },
            $inc: { attempts: 1 }
          }
        );
        console.error("Échec de synchronisation Neo4j; l’opération sera reprise.", erreur);
        break;
      }
    }
  } catch (erreur) {
    console.error("Erreur du worker de synchronisation.", erreur);
  } finally {
    actif = false;
  }
}

export function demarrerWorker() {
  const timer = setInterval(() => traiterFile().catch(() => {}), 3000);
  timer.unref();
}

export async function fermerNeo4j() {
  await driver.close();
}

export async function lireStatutSync() {
  const pending = await db.collection("sync").countDocuments({ $or: [{ status: "pending" }, { status: "error" }, { etat: "pending" }] });
  return { pending, derniereSynchronisation };
}

export async function lieuCategoriesAppreciees(visiteurId, ville) {
  const rows = await driver.executeQuery(
    `MATCH (v:Visiteur {id: $visiteurId})-[r:A_VISITE]->(l:Lieu)-[:APPARTIENT_A]->(c:Categorie)
     WHERE r.note >= 4
     WITH c, count(DISTINCT l) AS lieuxApprecies
     MATCH (c)<-[:APPARTIENT_A]-(suggestion:Lieu)
     WHERE NOT EXISTS { MATCH (:Visiteur {id: $visiteurId})-[:A_VISITE]->(suggestion) }
       AND ($ville = '' OR suggestion.ville = $ville)
     RETURN suggestion.id AS id, suggestion.nom AS nom, suggestion.ville AS ville,
            c.nom AS categorie, lieuxApprecies
     ORDER BY lieuxApprecies DESC, nom ASC`,
    { visiteurId, ville: ville ?? "" },
    { database: "neo4j" }
  );
  return rows.records.map(record => ({
    id: record.get("id"), nom: record.get("nom"), ville: record.get("ville"),
    categorie: record.get("categorie"), lieuxApprecies: record.get("lieuxApprecies").toNumber()
  }));
}

export async function lieuxProches(lieuId, ville) {
  const rows = await driver.executeQuery(
    `MATCH (depart:Lieu {id: $lieuId})
     MATCH path = shortestPath((depart)-[:PROCHE_DE*1..2]-(resultat:Lieu))
     WHERE resultat.id <> $lieuId AND ($ville = '' OR resultat.ville = $ville)
     RETURN DISTINCT resultat.id AS id, resultat.nom AS nom, resultat.ville AS ville,
            length(path) AS distance
     ORDER BY distance ASC, nom ASC`,
    { lieuId, ville: ville ?? "" },
    { database: "neo4j" }
  );
  return rows.records.map(record => ({
    id: record.get("id"), nom: record.get("nom"), ville: record.get("ville"),
    distance: record.get("distance").toNumber()
  }));
}

export async function visiteursCommun(visiteurId) {
  const rows = await driver.executeQuery(
    `MATCH (v:Visiteur {id: $visiteurId})-[:A_VISITE]->(l:Lieu)<-[:A_VISITE]-(autre:Visiteur)
     WHERE autre.id <> $visiteurId
     RETURN autre.id AS id, autre.nom AS nom, count(DISTINCT l) AS commun
     ORDER BY commun DESC, nom ASC`,
    { visiteurId },
    { database: "neo4j" }
  );
  return rows.records.map(record => ({
    id: record.get("id"), nom: record.get("nom"), commun: record.get("commun").toNumber()
  }));
}

export async function comparerHistoriques(visiteurA, visiteurB) {
  const rows = await driver.executeQuery(
    `MATCH (a:Visiteur {id: $visiteurA})-[:A_VISITE]->(l:Lieu)
     MATCH (b:Visiteur {id: $visiteurB})-[:A_VISITE]->(l)
     RETURN DISTINCT l.id AS id, l.nom AS nom, l.ville AS ville
     ORDER BY nom ASC`,
    { visiteurA, visiteurB },
    { database: "neo4j" }
  );
  return rows.records.map(record => ({ id: record.get("id"), nom: record.get("nom"), ville: record.get("ville") }));
}
