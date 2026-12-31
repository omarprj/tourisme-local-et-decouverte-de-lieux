# Tourisme local et découverte de lieux

Application web de gestion d'un catalogue touristique, des visites et des notes, qui propose de nouveaux lieux à chaque visiteur.
Chaque visiteur a son espace : favoris, historique, avis et recommandations expliquées. L'administrateur gère le catalogue, les comptes et la modération.

Projet de persistance polyglotte : **MongoDB** (source de référence, cluster shardé) et **Neo4j** (graphe de découverte).

| Couche | Technologie |
| --- | --- |
| Interface | React 18, Vite, Leaflet (carte), servie par nginx |
| API | Node.js 22, Express |
| Documents | MongoDB 7 : `mongos`, 3 serveurs de configuration, 2 shards de 3 membres |
| Graphe | Neo4j 5 (Neo4j Desktop), accès Bolt |

## Documentation

| Document | Contenu |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | schémas, modèles MongoDB et Neo4j, synchronisation, recommandation, sécurité |
| [API](docs/API.md) | routes, droits, paramètres |
| [Déploiement](docs/DEPLOIEMENT.md) | production, HTTPS, sauvegardes, surveillance |
| [Tests](docs/TESTS.md) | commandes, résultats, ce qui reste à vérifier |
| [Audit](docs/AUDIT.md) | problèmes trouvés, priorités, changements de comportement |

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

Pour protéger MongoDB par mot de passe, définir `MONGO_ROOT_PASSWORD` et `MONGO_APP_PASSWORD` avant de lancer le cluster, puis `MONGODB_URI=mongodb://tourisme:<MONGO_APP_PASSWORD>@localhost:27017/g08_tourisme?authSource=admin` pour l'API. Les données existantes sont conservées.

Les réglages possibles sont décrits dans [`.env.example`](.env.example). Sans serveur d'e-mail, les messages (vérification, mot de passe oublié) sont écrits dans `backend/courriers`.

## Commandes (dans `backend/`)

| Commande | Effet |
| --- | --- |
| `npm run seed:large` | ajoute le jeu de démonstration reproductible : 200 lieux réels dans 10 villes, 500 visiteurs fictifs, 10 catégories, 253 proximités, 20 000 visites simulées |
| `npm run import:graph` | reconstruit le graphe Neo4j depuis MongoDB, sans doublons |
| `npm run explain` | compare les requêtes avec et sans index, et affiche la répartition par shard |
| `npm run sauvegarder` | sauvegarde MongoDB dans `sauvegardes/` |
| `npm run restaurer -- <dossier>` | restaure une sauvegarde (API arrêtée) |
| `npm run admin:reinitialiser` | redonne l'accès au compte `APP_ADMIN_EMAIL` avec `APP_ADMIN_PASSWORD` |
| `npm run test:unitaires`, `test:integration`, `test:charge` | tests, voir [docs/TESTS.md](docs/TESTS.md) |

Avec Docker : `docker compose exec backend npm run seed:large`.

## Modèle de données

**MongoDB** (`g08_tourisme`) : `visiteurs`, `categories`, `lieux`, `visites`, `proximites`, `favoris`, `avis`, `signalements`, `utilisateurs`, `sessions`, `jetons`, `notifications`, `sync`, `compteurs` et `meta`.

**Neo4j** : `(Visiteur)-[:A_VISITE {nombreVisites, dateDerniereVisite, note}]->(Lieu)-[:APPARTIENT_A]->(Categorie)`, `(Visiteur)-[:A_FAVORI]->(Lieu)` et `(Lieu)-[:PROCHE_DE]->(Lieu)`, avec une contrainte d'unicité sur `id` pour chaque label.

## Ce que montre l'interface

- **Pour vous** : recommandations avec leurs raisons, par ville ou autour de soi.
- **Explorer** : recherche par texte, ville, catégorie, note et distance.
- **Mes favoris, Mes visites, Mon profil** : espace personnel, préférences, mot de passe.
- **Tableau de bord** : indicateurs comparés à la période précédente, visites par mois, par catégorie, par ville et par note, classements, exports CSV et PDF.
- **Carte** : lieux géolocalisés sur OpenStreetMap, filtres par ville et par catégorie, liens de proximité.
- **Découvertes** : suggestions Neo4j avec le lieu apprécié qui les motive, dessin du graphe d'un visiteur, lieux à un ou deux liens, comparaison de deux visiteurs.
- **Fiche d'un lieu** : photo, adresse, horaires, contact, notes, commentaires, lieux proches, partage et signalement.
- **Administration** : catalogue, visiteurs, visites, comptes, signalements et avis.
- **Supervision** : architecture, visites par shard, comparaison des effectifs MongoDB / Neo4j, suivi et relance de la synchronisation, reconstruction du graphe et mesure de l'effet des index.
- Recherche globale avec `Ctrl+K`, thème clair ou sombre, affichage adapté au téléphone.

## Données de démonstration et licences

Les noms, positions et descriptions des lieux sont réels (`backend/src/data/lieux.json`) : © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), textes de [Wikipédia](https://fr.wikipedia.org) (CC BY-SA 4.0) ou rédigés par l'équipe. **Les visiteurs, les visites et les notes sont simulés** et ne reflètent aucun avis réel.

Adresses, horaires, téléphones et sites viennent d'OpenStreetMap et peuvent avoir changé. Les 57 photos de lieux viennent de Wikimedia Commons ; l'auteur et la licence de chacune sont affichés dans la fiche et enregistrés dans `lieux.json`. Les images ont été recadrées et réduites.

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

Si Neo4j est arrêté, le catalogue, les visites et les statistiques restent utilisables. Les opérations restent en attente et sont reprises automatiquement. Une opération fautive est réessayée 6 fois puis mise de côté, sans bloquer les autres. L'interface affiche leur nombre et la date de la dernière synchronisation réussie.

## Comptes

- **Administrateur** : créé au premier démarrage avec `APP_ADMIN_EMAIL` et `APP_ADMIN_PASSWORD`. Il gère le catalogue, les comptes, la modération et la supervision. Le mot de passe se change dans « Mon profil ».
- **Visiteur** : créé depuis la page d'inscription. Il consulte le catalogue et gère ses propres visites, favoris, avis et préférences.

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

Toutes les routes sont décrites dans [docs/API.md](docs/API.md).

## Limites

- Les visites et les notes sont simulées : les classements ne disent rien de la fréquentation réelle.
- 57 lieux sur 200 ont une photo, et environ un tiers une adresse ou des horaires.
- La recommandation suit des règles fixes, sans apprentissage automatique.
- Tout le cluster tourne sur une seule machine : il montre le sharding, il ne résiste pas à la perte de cette machine.
- Le fond de carte demande une connexion Internet.
