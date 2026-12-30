# Tourisme local et découverte de lieux

Application web de gestion d'un catalogue touristique, des visites et des notes, qui propose de nouveaux lieux à chaque visiteur.
Projet de persistance polyglotte : **MongoDB** (source de référence, cluster shardé) et **Neo4j** (graphe de découverte).

| Couche | Technologie |
| --- | --- |
| Interface | React 18, Vite, Leaflet (carte), servie par nginx |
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
| `npm run seed:large` | ajoute le jeu de démonstration reproductible : 200 lieux réels dans 10 villes, 500 visiteurs fictifs, 10 catégories, 253 proximités, 20 000 visites simulées |
| `npm run import:graph` | reconstruit le graphe Neo4j depuis MongoDB, sans doublons |
| `npm run explain` | compare les requêtes avec et sans index, et affiche la répartition par shard |
| `npm test` | tests d'intégration (backend, MongoDB et Neo4j démarrés) |

Avec Docker : `docker compose exec backend npm run seed:large`.

## Modèle de données

**MongoDB** (`g08_tourisme`) : `visiteurs`, `categories`, `lieux`, `visites`, `proximites`, `sync` (opérations à appliquer au graphe), `compteurs`, `meta` et `utilisateurs` (comptes).

**Neo4j** : `(Visiteur)-[:A_VISITE {nombreVisites, dateDerniereVisite, note}]->(Lieu)-[:APPARTIENT_A]->(Categorie)` et `(Lieu)-[:PROCHE_DE]->(Lieu)`, avec une contrainte d'unicité sur `id` pour chaque label.

## Ce que montre l'interface

- **Tableau de bord** : indicateurs comparés à la période précédente, visites par mois, par catégorie, par ville et par note, classements, exports CSV.
- **Carte** : lieux géolocalisés sur OpenStreetMap, filtres par ville et par catégorie, liens de proximité.
- **Découvertes** : suggestions Neo4j avec le lieu apprécié qui les motive, dessin du graphe d'un visiteur, lieux à un ou deux liens, comparaison de deux visiteurs.
- **Fiches** : chaque lieu et chaque visiteur a une fiche avec ses statistiques, ses proximités ou ses suggestions.
- **Supervision** : architecture, visites par shard, comparaison des effectifs MongoDB / Neo4j, synchronisation en attente, reconstruction du graphe et mesure de l'effet des index.
- Recherche globale avec `Ctrl+K`, thème clair ou sombre, affichage adapté au téléphone.

## Données de démonstration et licences

Les noms, positions et descriptions des lieux sont réels (`backend/src/data/lieux.json`) : © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), textes de [Wikipédia](https://fr.wikipedia.org) (CC BY-SA 4.0) ou rédigés par l'équipe. **Les visiteurs, les visites et les notes sont simulés** et ne reflètent aucun avis réel.

Photo de connexion : [Jemaa el-Fna](https://commons.wikimedia.org/wiki/File:Jemaa_el-Fnaa_Marrakech_at_sunset.jpg), par Herokk (CC BY-SA 4.0). Le fond de carte et ses tuiles demandent une connexion Internet.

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

## Comptes

- **Administrateur** : défini par `APP_ADMIN_EMAIL` et `APP_ADMIN_PASSWORD`, tous les droits.
- **Membre** : créé depuis la page d'inscription (`utilisateurs` dans MongoDB, mot de passe haché avec scrypt). Il consulte, ajoute et modifie ; il ne peut ni supprimer ni reconstruire le graphe.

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

Toutes les routes, sauf `/api/health`, `/api/auth/login` et `/api/auth/register`, exigent `Authorization: Bearer <jeton>`.

| Route | Méthodes |
| --- | --- |
| `/api/auth/login`, `/api/auth/register` | POST |
| `/api/auth/compte` (supprime son propre compte) | DELETE |
| `/api/visiteurs`, `/api/categories`, `/api/lieux`, `/api/visites` | GET, POST, PATCH `/:id`, DELETE `/:id` |
| `/api/lieux/:id/fiche`, `/api/visiteurs/activite` | GET |
| `/api/proximites` | GET, POST, DELETE `/:id` |
| `/api/dashboard`, `/api/dashboard/synthese`, `/api/dashboard/export-*.csv` | GET |
| `/api/dashboard/neo4j` | POST |
| `/api/sync` | GET |
| `/api/dashboard/graphe/:visiteurId` | GET |
| `/api/supervision`, `/api/supervision/index` | GET |
| `/api/supervision/reconstruire` | POST |

## Limites

Projet de développement local : MongoDB sans authentification (ports liés à `127.0.0.1`), inscription ouverte sans vérification de l'e-mail, blocage de 5 minutes après 5 échecs de connexion, pas de HTTPS.
