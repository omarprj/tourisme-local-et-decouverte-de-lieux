# Tests

## Lancer les tests

Dans `backend/`. Les tests d'intégration demandent MongoDB, Neo4j et l'API démarrés. Ils créent leurs propres données puis les suppriment.

| Commande | Contenu |
| --- | --- |
| `npm run test:unitaires` | validation, mots de passe, jetons, délais de reprise ; sans base de données |
| `npm run test:integration` | scénario du cahier des charges, règles métier, comptes |

`API_URL` permet de viser une autre adresse que `http://localhost:3000`.

## Résultats du 1er janvier 2027

Poste Windows 10, cluster MongoDB 7 (2 shards, 9 membres) et Neo4j 5.26 sur la même machine, jeu de 20 000 visites.

| Test | Résultat |
| --- | --- |
| Unitaires | 10 réussis sur 10 |
| Scénario du cahier des charges (intégration) | 10 réussis sur 10 |
| Compilation de l'interface | réussie |
| Écrans dans Chrome (1366 px, connexion administrateur) | aucune erreur de page ni réponse en erreur |
| API dont l'adresse Neo4j est injoignable | écriture et lectures MongoDB acceptées, message « suggestions en attente » |

## Pas encore vérifié

- Arrêt réel du serveur Neo4j puis reprise, avec cette version (la panne a été simulée par une adresse injoignable).
- Démarrage des conteneurs Docker et CI GitHub.
- Navigateurs autres que Chrome, affichage sur téléphone.
