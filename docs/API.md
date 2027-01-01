# API

Base : `/api`. Toutes les routes, sauf la connexion et l'état de santé, demandent l'en-tête `Authorization: Bearer <jeton>`.

## Session

| Route | Effet |
| --- | --- |
| `POST /auth/login` `{email, password}` | jeton d'accès (15 minutes) et cookie de session `HttpOnly` |
| `POST /auth/renouveler` | nouveau jeton à partir du cookie |
| `POST /auth/deconnexion` | ferme la session |

Il n'y a pas d'inscription publique. Cinq mots de passe faux bloquent l'adresse pendant cinq minutes (429).

## Gestion

| Route | Effet |
| --- | --- |
| `GET, POST /visiteurs`, `PATCH, DELETE /visiteurs/:id` | `{nom, email}` |
| `GET /visiteurs/activite` | nombre de visites, moyenne et dernière visite par visiteur |
| `GET, POST /categories`, `PATCH, DELETE /categories/:id` | `{nom}` |
| `GET, POST /lieux`, `PATCH, DELETE /lieux/:id` | `{nom, ville, categorieId, description?}` ; filtres `ville`, `categorieId`, `recherche` |
| `GET, POST /visites`, `PATCH, DELETE /visites/:id` | `{visiteurId, lieuId, date, note}` ; seules la date et la note se modifient |
| `GET, POST /proximites`, `DELETE /proximites/:id` | `{lieuAId, lieuBId}`, même ville |
| `GET /dashboard?debut&fin` | MongoDB : `visitesParMois` (période) et `moyennesParLieu` (toutes les visites) |
| `POST /dashboard/neo4j` `{visiteurId?, ville?, lieuId?, visiteurA?, visiteurB?}` | `suggestions`, `visiteursCommuns`, `lieuxProches`, `historiquesCommuns` |
| `GET /sync` | opérations en attente et date de la dernière réussite |

## Santé

`GET /health`, `/health/live`, `/health/ready`.

## Erreurs

`{"erreur": "message"}` avec 400 (saisie), 401, 403, 404, 409 (référence ou doublon), 429.
