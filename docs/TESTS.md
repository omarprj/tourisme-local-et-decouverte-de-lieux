# Tests

## Lancer les tests

Dans `backend/`. Les tests d'intégration demandent MongoDB, Neo4j et l'API démarrés, de préférence avec une base de test. L'API doit être lancée avec `RATE_LIMIT=100000`, sinon la limite de requêtes interrompt les tests.

| Commande | Contenu |
| --- | --- |
| `npm run test:unitaires` | recommandation, distances, validation, mots de passe, délais de reprise ; sans base de données |
| `npm run test:integration` | scénario du cahier des charges, parcours d'un visiteur, sécurité |
| `npm run test:charge -- 20 8` | 20 utilisateurs simultanés, 8 secondes par scénario |

## Résultats du 31 décembre 2026

Exécutés sur un poste Windows 10, avec un cluster MongoDB 7 authentifié (2 shards, 9 membres) et Neo4j 5.26 sur la même machine.

| Test | Résultat |
| --- | --- |
| Unitaires | 22 réussis sur 22 |
| Scénario du cahier des charges | 13 sur 13 |
| Parcours visiteur et administrateur (API) | 13 sur 13 |
| Sécurité (rôles, injection, CSRF, sessions, limites) | 10 sur 10 |
| Navigateur (Chrome, 1366 px et 390 px, clair et sombre, build de production avec sa CSP) | parcours complets sans erreur de page |
| Mot de passe oublié et vérification d'e-mail dans le navigateur | réussi |
| Démarrage en production avec des secrets faibles | refusé, comme prévu |
| Mode production sur une base vide et authentifiée | démarrage, cookie `Secure`, HSTS, origine étrangère refusée (403) |
| Réinitialisation du compte administrateur | réussi |
| Neo4j arrêté pendant une écriture | visite enregistrée, puis graphe identique à MongoDB après reprise |
| Opération de synchronisation fautive | isolée, abandonnée après 6 essais, relancée |
| Sauvegarde puis restauration | 20 004 visites restaurées, graphe reconstruit |
| Scripts d'initialisation sécurisés, sur des serveurs MongoDB locaux à un membre | réussi, deux fois de suite |
| `docker compose config`, développement et production | valide |

Charge, 20 utilisateurs simultanés et 20 000 visites :

| Lecture | Requêtes/s | Médiane | 95 % sous | Erreurs |
| --- | --- | --- | --- | --- |
| Recherche avancée | 79 | 233 ms | 339 ms | 0 |
| Fiche d'un lieu | 115 | 168 ms | 224 ms | 0 |
| Tableau de bord | 201 | 97 ms | 136 ms | 0 |
| Recommandations | 30 | 627 ms | 952 ms | 0 |
| Lieux proches (Neo4j) | 198 | 95 ms | 155 ms | 0 |

## Pas encore exécuté

- **Démarrage réel des conteneurs**, en développement comme en production : Docker n'était pas démarré sur le poste. Le travail « Pile de production » de la CI le fera au premier envoi sur GitHub.
- **La CI elle-même** : le fichier est valide, mais aucun envoi n'a encore eu lieu.
- Envoi par un vrai serveur SMTP : les messages ont été vérifiés dans le dossier `courriers`.
- Navigateurs autres que Chrome, et lecteur d'écran.
