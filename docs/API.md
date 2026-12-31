# API

Base : `/api`. Corps et réponses en JSON. Une erreur a la forme `{ "erreur": "message" }`.

**Accès** : `P` public, `C` compte connecté, `V` compte avec profil visiteur, `A` administrateur. Hors `P`, envoyer `Authorization: Bearer <jeton>`.

Listes paginées : `page` et `limite` ; réponse `{ elements, total, page, pages }`.

## Comptes

| Méthode | Route | Accès | Corps ou effet |
| --- | --- | --- | --- |
| POST | `/auth/register` | P | `{nom, email, password}` |
| POST | `/auth/login` | P | `{email, password}` → `{token, utilisateur}` et cookie de session |
| POST | `/auth/renouveler` | cookie | nouveau jeton de 15 minutes |
| POST | `/auth/deconnexion` | cookie | ferme la session |
| POST | `/auth/mot-de-passe-oublie` | P | `{email}` → 202 dans tous les cas |
| POST | `/auth/reinitialiser` | P | `{jeton, password}` |
| POST | `/auth/verifier-email` | P | `{jeton}` |
| POST | `/auth/renvoyer-verification` | C | |
| DELETE | `/auth/compte` | C | supprime son compte |

## Espace personnel

| Méthode | Route | Accès | Détail |
| --- | --- | --- | --- |
| GET, PATCH | `/moi` | C | profil ; `{nom, email, password}` (mot de passe demandé pour changer d'e-mail) |
| PUT | `/moi/mot-de-passe` | C | `{actuel, nouveau}` |
| PUT | `/moi/preferences` | V | `{categories, villes}` |
| GET | `/moi/recommandations` | V | `ville`, `categorieId`, `latitude`, `longitude`, `limite` |
| GET | `/moi/favoris` | V | `?ids=1` pour les identifiants seulement |
| PUT, DELETE | `/moi/favoris/:lieuId` | V | |
| GET, POST | `/moi/visites` | V | `{lieuId, date, note, commentaire}` |
| PATCH, DELETE | `/moi/visites/:id` | V | seulement les siennes |
| GET | `/moi/notifications` | C | |
| POST | `/moi/notifications/lues` | C | |

## Catalogue

| Méthode | Route | Accès | Détail |
| --- | --- | --- | --- |
| GET | `/lieux`, `/categories`, `/proximites` | C | listes complètes |
| GET | `/lieux/recherche` | C | `recherche`, `ville`, `categorieId`, `noteMin`, `latitude`, `longitude`, `rayonKm`, `tri` = `pertinence`, `note`, `popularite`, `nom` ou `distance` |
| GET | `/lieux/:id/fiche` | C | informations, notes, dernières visites |
| GET | `/lieux/:id/avis` | C | commentaires publics |
| PUT, DELETE | `/lieux/:id/avis` | V | `{commentaire}` ; il faut avoir visité le lieu |
| POST | `/signalements` | C | `{lieuId, type, message}` ; `type` = `ferme`, `incorrect`, `position` ou `autre` |
| POST, PATCH, DELETE | `/lieux`, `/categories` | A | `PATCH` et `DELETE` sur `/:id` |
| POST, DELETE | `/proximites` | A | |

## Statistiques et graphe

| Méthode | Route | Accès | Détail |
| --- | --- | --- | --- |
| GET | `/dashboard`, `/dashboard/synthese` | C | `debut`, `fin`, `ville`, `categorieId` |
| GET | `/dashboard/graphe/:visiteurId` | C | un visiteur ne voit que le sien |
| POST | `/dashboard/neo4j` | C | suggestions, lieux proches, comparaison |
| GET | `/dashboard/export-visites.csv`, `/dashboard/export-statistiques.csv`, `/dashboard/export-statistiques.pdf` | A | mêmes filtres |

## Administration

| Méthode | Route | Détail |
| --- | --- | --- |
| GET | `/utilisateurs` | `recherche`, `role` |
| PATCH, DELETE | `/utilisateurs/:id` | `{role, actif, emailVerifie}` |
| GET, PATCH | `/signalements`, `/signalements/:id` | `{statut}` = `nouveau`, `traite` ou `rejete` |
| GET, PATCH | `/avis`, `/avis/:id` | `{masque}` |
| GET, POST, PATCH, DELETE | `/visiteurs`, `/visites` | gestion |
| GET | `/visiteurs/activite`, `/visiteurs/:id/recommandations` | |
| GET | `/supervision`, `/supervision/index` | cluster, cohérence, synchronisation, index |
| POST | `/supervision/relancer`, `/supervision/reconstruire` | |

## Exploitation

| Route | Accès | Détail |
| --- | --- | --- |
| `/health` | P | le processus répond |
| `/health/ready` | P | 503 si MongoDB manque ; `degrade` si seul Neo4j manque |
| `/metrics` | jeton `METRICS_TOKEN` | format Prometheus |
| `/sync` | C | opérations en attente |

## Codes d'erreur

`400` donnée invalide, `401` non connecté, `403` droit ou origine refusé, `404` introuvable, `409` conflit (doublon, élément utilisé), `429` trop de requêtes, `503` base indisponible.
