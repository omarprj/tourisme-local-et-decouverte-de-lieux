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

// Signaux du graphe pour la recommandation hybride.
// communaute : visiteurs partageant au moins deux lieux aimés, puis lieux qu'ils ont aimés.
// voisins : lieux reliés par PROCHE_DE à un lieu aimé ou favori.
export async function signauxGraphe(visiteurId) {
  const [communaute, voisins] = await Promise.all([
    lire(
      `MATCH (v:Visiteur {id: $visiteurId})-[a:A_VISITE]->(l:Lieu)<-[b:A_VISITE]-(autre:Visiteur)
       WHERE a.note >= 4 AND b.note >= 4 AND autre <> v
       WITH v, autre, count(l) AS communs
       WHERE communs >= 2
       ORDER BY communs DESC, autre.id LIMIT 50
       MATCH (autre)-[c:A_VISITE]->(s:Lieu)
       WHERE c.note >= 4 AND NOT EXISTS { (v)-[:A_VISITE]->(s) }
       RETURN s.id AS id, count(DISTINCT autre) AS total`,
      { visiteurId }
    ),
    lire(
      `MATCH (v:Visiteur {id: $visiteurId})-[r:A_VISITE|A_FAVORI]->(l:Lieu)-[:PROCHE_DE]-(s:Lieu)
       WHERE (type(r) = 'A_FAVORI' OR r.note >= 4) AND NOT EXISTS { (v)-[:A_VISITE]->(s) }
       RETURN s.id AS id, min(l.nom) AS nom`,
      { visiteurId }
    )
  ]);
  return {
    communaute: new Map(communaute.map(x => [x.id, x.total])),
    voisins: new Map(voisins.map(x => [x.id, x.nom]))
  };
}

// Voisinage d'un visiteur : ses dernières visites, leurs catégories et les lieux à découvrir.
export async function voisinage(visiteurId) {
  const visites = await lire(
    `MATCH (:Visiteur {id: $visiteurId})-[r:A_VISITE]->(l:Lieu)
     OPTIONAL MATCH (l)-[:APPARTIENT_A]->(c:Categorie)
     RETURN l.id AS id, l.nom AS nom, r.note AS note, c.id AS categorieId, c.nom AS categorie
     ORDER BY r.dateDerniereVisite DESC, id LIMIT 8`,
    { visiteurId }
  );
  const suggestions = (await lire(
    `MATCH (v:Visiteur {id: $visiteurId})-[r:A_VISITE]->(l:Lieu)-[:APPARTIENT_A]->(c:Categorie)
     WHERE r.note >= 4 AND l.id IN $affiches
     WITH DISTINCT v, c
     MATCH (c)<-[:APPARTIENT_A]-(s:Lieu)
     WHERE NOT (v)-[:A_VISITE]->(s)
     OPTIONAL MATCH (s)-[p:PROCHE_DE]-(voisin:Lieu) WHERE voisin.id IN $affiches
     WITH s, c, count(p) AS liens
     RETURN s.id AS id, s.nom AS nom, c.id AS categorieId
     ORDER BY liens DESC, nom LIMIT 6`,
    { visiteurId, affiches: visites.map(v => v.id) }
  ));
  const proximites = await lire(
    `MATCH (a:Lieu)-[:PROCHE_DE]->(b:Lieu) WHERE a.id IN $ids AND b.id IN $ids
     RETURN a.id AS de, b.id AS vers`,
    { ids: [...visites, ...suggestions].map(x => x.id) }
  );
  return { visites, suggestions, proximites };
}

// Supprime les nœuds de l'application (et leurs relations) avant une reconstruction.
export async function viderGraphe() {
  const session = driver.session();
  try {
    await session.run(
      `MATCH (n) WHERE n:Visiteur OR n:Lieu OR n:Categorie
       CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 1000 ROWS`
    );
  } finally {
    await session.close();
  }
}
