# Tourisme local et découverte de lieux

Application web de gestion d'un catalogue touristique, des visites et des notes, qui propose de nouveaux lieux à chaque visiteur.
Projet de persistance polyglotte : **MongoDB** (source de référence, cluster shardé) et **Neo4j** (graphe de découverte).

| Couche | Technologie |
| --- | --- |
| Interface | React 18, Vite, servie par nginx |
| API | Node.js 22, Express |
| Documents | MongoDB 7 : `mongos`, 3 serveurs de configuration, 2 shards de 3 membres |
| Graphe | Neo4j 5 (Neo4j Desktop), accès Bolt |

## Démarrage avec Docker

1. Dans Neo4j Desktop, créer et démarrer une instance locale.
2. Copier `.env.example` vers `.env` et renseigner `NEO4J_PASSWORD`.
3. `docker compose up --build`
4. Ouvrir <http://localhost:5173> (compte par défaut : `admin@tourisme.local` / `admin123`).

## Démarrage sans Docker

Il faut Node.js 22, les exécutables `mongod` et `mongos` 7.0 et Neo4j.

```powershell
cd backend ; npm ci
$env:MONGO_BIN = "C:\chemin\vers\mongodb\bin"
node ..\infra\local\start-cluster.mjs          # terminal 1 : le cluster complet
$env:NEO4J_PASSWORD = "..." ; npm start        # terminal 2 : l'API
cd ..\frontend ; npm ci ; npm run dev          # terminal 3 : l'interface
```

## Commandes (dans `backend/`)

| Commande | Effet |
| --- | --- |
| `npm run seed:large` | ajoute le jeu synthétique reproductible : 500 visiteurs, 200 lieux, 10 catégories, 253 proximités, 20 000 visites |
| `npm run import:graph` | reconstruit le graphe Neo4j depuis MongoDB, sans doublons |
| `npm run explain` | compare les requêtes avec et sans index, et affiche la répartition par shard |
| `npm test` | tests d'intégration (backend, MongoDB et Neo4j démarrés) |

Avec Docker : `docker compose exec backend npm run seed:large`.

## Modèle de données

**MongoDB** (`g08_tourisme`) : `visiteurs`, `categories`, `lieux`, `visites`, `proximites`, `sync` (opérations à appliquer au graphe), `compteurs` et `meta`.

**Neo4j** : `(Visiteur)-[:A_VISITE {nombreVisites, dateDerniereVisite, note}]->(Lieu)-[:APPARTIENT_A]->(Categorie)` et `(Lieu)-[:PROCHE_DE]->(Lieu)`, avec une contrainte d'unicité sur `id` pour chaque label.

## Ce que montre l'interface

- **Découvertes** : chaque suggestion indique le lieu apprécié qui l'a motivée, et un dessin du voisinage Neo4j du visiteur.
- **Supervision** : visites par shard, comparaison des effectifs MongoDB / Neo4j, synchronisation en attente, reconstruction du graphe et mesure de l'effet des index.

## Sharding et index

`visites` est partitionnée avec la clé `{ visiteurId: "hashed" }` :

- c'est la collection qui grossit le plus ;
- `visiteurId` a de nombreuses valeurs distinctes, et le hachage répartit les écritures sur les deux shards ;
- l'historique d'un visiteur, requête la plus fréquente, n'interroge qu'un shard ;
- contrepartie : les statistiques par lieu interrogent les deux shards.

Les autres collections restent non shardées. Index métier : `{visiteurId: 1, date: -1}` et `{lieuId: 1, note: -1}` sur `visites` ; unicité de `{lieuAId, lieuBId}` sur `proximites`.

Mesure sur le jeu synthétique (`npm run explain`) :

| Requête | Sans index : documents examinés | Avec index | Shards interrogés |
| --- | --- | --- | --- |
| Historique d'un visiteur | tout le shard (environ 10 000) | les seules visites du visiteur | 1 |
| Notes d'un lieu | toute la collection (environ 20 000) | les seules visites du lieu | 2 |

## Synchronisation et pannes

Chaque modification métier et son opération `sync` sont écrites dans la même transaction MongoDB. Un traitement du backend applique les opérations à Neo4j dans l'ordre des versions, chacune dans une transaction Neo4j. Il relit toujours MongoDB et écrit avec `MERGE` : rejouer une opération ne change rien.

Si Neo4j est arrêté, le catalogue, les visites et les statistiques restent utilisables. Les opérations restent en attente (`etat` : `pending` ou `error`) et sont reprises automatiquement. L'interface affiche leur nombre et la date de la dernière synchronisation réussie.

## Règles métier

- note entière de 1 à 5, date de visite non future (fuseau `Africa/Casablanca`) ;
- la préférence d'un lieu est la note de la visite la plus récente (départage par identifiant) ; 4 ou 5 = lieu apprécié ;
- proximité entre deux lieux distincts d'une même ville, une seule par paire ;
- pas de suppression d'un visiteur ou d'un lieu référencé par une visite, ni d'une catégorie utilisée ;
- « visiteurs aux lieux communs » : au moins deux lieux distincts en commun.

## Scénario de démonstration

Les données initiales reprennent le cahier des charges : L1 (musée), L2 (jardin), L3 (galerie), proximités L1–L2 et L2–L3, Amine a visité L1 et L2, Sara n'a encore rien visité.

1. Visite de Sara à L1, note 5 : L3 est suggéré ; depuis L1, L2 est à 1 lien et L3 à 2.
2. Visite de Sara à L2, note 4 : Sara et Amine ont deux lieux communs.
3. Retour de Sara à L1 à une date ultérieure, note 2 : L3 n'est plus suggéré.

## API

Toutes les routes, sauf `/api/health` et `/api/auth/login`, exigent `Authorization: Bearer <jeton>`.

| Route | Méthodes |
| --- | --- |
| `/api/auth/login` | POST |
| `/api/visiteurs`, `/api/categories`, `/api/lieux`, `/api/visites` | GET, POST, PATCH `/:id`, DELETE `/:id` |
| `/api/proximites` | GET, POST, DELETE `/:id` |
| `/api/dashboard`, `/api/dashboard/export-*.csv` | GET |
| `/api/dashboard/neo4j` | POST |
| `/api/sync` | GET |
| `/api/dashboard/graphe/:visiteurId` | GET |
| `/api/supervision`, `/api/supervision/index` | GET |
| `/api/supervision/reconstruire` | POST |

## Limites

Projet de développement local : MongoDB sans authentification (ports liés à `127.0.0.1`), un seul compte d'administration (blocage de 5 minutes après 5 échecs), pas de HTTPS.
