# Tourisme local et découverte de lieux

Interface de gestion d'un catalogue touristique et des visites notées, qui suggère de nouveaux lieux à chaque visiteur.

Projet de persistance polyglotte : **MongoDB** (source de référence, cluster shardé) et **Neo4j** (graphe de découverte).

| Couche | Technologie |
| --- | --- |
| Interface | React 18, Vite, servie par nginx |
| API | Node.js 22, Express |
| Documents | MongoDB 7 : `mongos`, 3 serveurs de configuration, 2 shards de 3 membres |
| Graphe | Neo4j 5 (Neo4j Desktop), accès Bolt |

Documentation : [architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [tests](docs/TESTS.md).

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

## Les écrans

- **Dashboard** : visites par mois sur une période et note moyenne de chaque lieu (MongoDB) ; lieux recommandés, lieux proches, visiteurs aux lieux communs et comparaison de deux visiteurs (Neo4j).
- **Visiteurs** : profils, historique, catégories appréciées et suggestions.
- **Lieux et catégories** : ajout, affichage, recherche, modification, suppression.
- **Visites** : enregistrement, correction de la date et de la note, suppression.
- **Proximités** : liens entre lieux d'une même ville.

## Connexion

Un seul compte, créé au premier démarrage avec `APP_ADMIN_EMAIL` et `APP_ADMIN_PASSWORD`. Les visiteurs sont des fiches : ils ne se connectent pas.

## Commandes (dans `backend/`)

| Commande | Effet |
| --- | --- |
| `npm run seed:large` | jeu de démonstration reproductible : 200 lieux, 500 visiteurs fictifs, 20 000 visites simulées |
| `npm run import:graph` | reconstruit le graphe Neo4j depuis MongoDB, sans doublons |
| `npm run explain` | compare les requêtes avec et sans index, et affiche la répartition par shard |
| `npm run admin:reinitialiser` | redonne l'accès au compte administrateur |
| `npm run test:unitaires`, `npm run test:integration` | tests |

## Sharding et index

`visites` est partitionnée avec `{ visiteurId: "hashed" }` : c'est la collection qui grossit le plus, la clé a beaucoup de valeurs, le hachage répartit les écritures, et l'historique d'un visiteur n'interroge qu'un shard. En contrepartie, les statistiques par lieu interrogent les deux. Index : `{visiteurId: 1, date: -1}` et `{lieuId: 1, note: -1}`.

## Synchronisation et pannes

Chaque modification et son opération `sync` sont écrites dans la même transaction MongoDB. Le backend les applique à Neo4j dans l'ordre des versions, avec `MERGE`. Si Neo4j est arrêté, le catalogue, les visites et les statistiques restent utilisables ; les opérations sont reprises automatiquement.

## Scénario de démonstration

L1 (musée), L2 (jardin), L3 (galerie), proximités L1–L2 et L2–L3, Amine a visité L1 et L2.

1. Visite de Sara à L1, note 5 : L3 est suggéré ; depuis L1, L2 est à 1 lien et L3 à 2.
2. Visite de Sara à L2, note 4 : Sara et Amine ont deux lieux communs.
3. Retour de Sara à L1 plus tard, note 2 : `nombreVisites` = 2, note 2, L3 n'est plus suggéré.

## Données de démonstration et licences

Les noms et descriptions des lieux (`backend/src/data/lieux.json`) viennent des contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), de [Wikipédia](https://fr.wikipedia.org) (CC BY-SA 4.0) ou de l'équipe. **Les visiteurs, les visites et les notes sont simulés.** Photo de connexion : Jemaa el-Fna, par Herokk (CC BY-SA 4.0).
