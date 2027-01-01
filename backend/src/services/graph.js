// Accès à Neo4j : contraintes et requêtes Cypher de découverte.
import neo4j from "neo4j-driver";

export const driver = neo4j.driver(
  process.env.NEO4J_URI ?? "bolt://localhost:7687",
  neo4j.auth.basic(process.env.NEO4J_USER ?? "neo4j", process.env.NEO4J_PASSWORD ?? ""),
  { connectionTimeout: 3000, connectionAcquisitionTimeout: 5000, maxTransactionRetryTime: 3000, disableLosslessIntegers: true }
);

let contraintesCreees = false;

export async function assurerContraintes() {
  if (contraintesCreees) return;
  for (const label of ["Visiteur", "Lieu", "Categorie"]) {
    await driver.executeQuery(
      `CREATE CONSTRAINT ${label.toLowerCase()}_id_unique IF NOT EXISTS FOR (n:${label}) REQUIRE n.id IS UNIQUE`
    );
  }
  contraintesCreees = true;
}

async function lire(requete, parametres) {
  const { records } = await driver.executeQuery(requete, parametres, { routing: "READ" });
  return records.map(record => record.toObject());
}

export const suggestionsParCategorie = visiteurId => lire(
  `MATCH (v:Visiteur {id: $visiteurId})-[r:A_VISITE]->(l:Lieu)-[:APPARTIENT_A]->(c:Categorie)
   WHERE r.note >= 4
   WITH v, c, count(DISTINCT l) AS lieuxApprecies, collect(DISTINCT l.id)[..2] AS raisons
   MATCH (c)<-[:APPARTIENT_A]-(s:Lieu)
   WHERE NOT (v)-[:A_VISITE]->(s)
   RETURN s.id AS id, c.nom AS categorie, lieuxApprecies, raisons
   ORDER BY lieuxApprecies DESC, s.nom`,
  { visiteurId }
);

export const lieuxProches = lieuId => lire(
  `MATCH chemin = (depart:Lieu {id: $lieuId})-[:PROCHE_DE*1..2]-(resultat:Lieu)
   WHERE resultat <> depart
   RETURN resultat.id AS id, min(length(chemin)) AS distance
   ORDER BY distance, id`,
  { lieuId }
);

export const visiteursCommuns = visiteurId => lire(
  `MATCH (v:Visiteur {id: $visiteurId})-[:A_VISITE]->(l:Lieu)<-[:A_VISITE]-(autre:Visiteur)
   WHERE autre <> v
   WITH autre, count(DISTINCT l) AS commun
   WHERE commun >= 2
   RETURN autre.id AS id, autre.nom AS nom, commun
   ORDER BY commun DESC, nom`,
  { visiteurId }
);

export const lieuxCommuns = (visiteurA, visiteurB) => lire(
  `MATCH (:Visiteur {id: $visiteurA})-[:A_VISITE]->(l:Lieu)<-[:A_VISITE]-(:Visiteur {id: $visiteurB})
   RETURN DISTINCT l.id AS id`,
  { visiteurA, visiteurB }
);

