# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
  N[Navigateur<br/>React] -->|HTTPS| C[Caddy<br/>production]
  C --> W[nginx<br/>interface]
  W -->|/api| A[API Express]
  A -->|lectures et écritures| M[mongos]
  M --> CF[(cfgRS<br/>3 membres)]
  M --> S1[(shard1RS<br/>3 membres)]
  M --> S2[(shard2RS<br/>3 membres)]
  A -->|worker de synchronisation| G[(Neo4j)]
  A -->|requêtes de graphe| G
  A --> E[Serveur d'e-mail<br/>ou dossier courriers]
```

MongoDB contient toutes les données. Neo4j n'en contient qu'une copie utile aux parcours : si elle est perdue, elle se reconstruit.

| Dossier | Rôle |
| --- | --- |
| `backend/src/routes` | adresses de l'API, validation, droits |
| `backend/src/services` | règles métier, synchronisation, recommandation, PDF, e-mails |
| `backend/src/lib` | authentification, validation, journaux, métriques, distances |
| `backend/src/migrations.js` | mises à jour uniques des données existantes |
| `frontend/src/pages` | une page par fichier, chargée à la demande |
| `infra` | cluster local, scripts MongoDB, Caddy |

## Modèle MongoDB

```mermaid
erDiagram
  UTILISATEURS |o--o| VISITEURS : "profil"
  UTILISATEURS ||--o{ SESSIONS : ouvre
  UTILISATEURS ||--o{ JETONS : "e-mail, mot de passe"
  UTILISATEURS ||--o{ NOTIFICATIONS : recoit
  UTILISATEURS ||--o{ SIGNALEMENTS : envoie
  CATEGORIES ||--o{ LIEUX : classe
  VISITEURS ||--o{ VISITES : fait
  LIEUX ||--o{ VISITES : recoit
  VISITEURS ||--o{ FAVORIS : garde
  LIEUX ||--o{ FAVORIS : "est garde"
  VISITEURS ||--o{ AVIS : ecrit
  LIEUX ||--o{ AVIS : recoit
  LIEUX ||--o{ SIGNALEMENTS : concerne
  LIEUX ||--o{ PROXIMITES : "lieuA, lieuB"
  LIEUX { string nom string ville number latitude number longitude string adresse string horaires array photos }
  VISITES { objectId visiteurId objectId lieuId date date int note }
  AVIS { objectId visiteurId objectId lieuId string commentaire bool masque }
  UTILISATEURS { string email string motDePasse string role bool actif bool emailVerifie objectId visiteurId }
```

S'y ajoutent `sync` (file d'opérations), `compteurs` et `meta` (migrations, état de la synchronisation).

Un **utilisateur** est un compte de connexion ; un **visiteur** est la personne qui visite. Les 500 visiteurs de démonstration n'ont pas de compte. Si un visiteur existe déjà avec l'adresse d'un nouveau compte, il n'est rattaché qu'après vérification de l'e-mail.

### Sharding

Seule `visites` est partitionnée, avec `{ visiteurId: "hashed" }` : c'est la collection qui grossit, la clé a beaucoup de valeurs et le hachage équilibre les écritures. L'historique d'un visiteur ne lit qu'un shard. En contrepartie, les statistiques par lieu lisent les deux.

### Index principaux

| Collection | Index | Usage |
| --- | --- | --- |
| `visites` | `{visiteurId, date:-1}`, `{lieuId, note:-1}`, `{date:-1}`, `{visiteurId:"hashed"}` | historique, notes d'un lieu, périodes, sharding |
| `lieux` | `{ville, nom}`, `{categorieId}` | tri et filtres |
| `favoris`, `avis` | `{visiteurId, lieuId}` unique | un seul par visiteur et par lieu |
| `proximites` | `{lieuAId, lieuBId}` unique | une seule par paire |
| `sync` | `{etat, version}`, TTL 7 jours | file, historique |
| `sessions`, `jetons`, `notifications` | TTL | suppression automatique |

`npm run explain` mesure l'effet des deux index métier.

## Modèle Neo4j

```mermaid
flowchart LR
  V((Visiteur)) -->|"A_VISITE {nombreVisites, dateDerniereVisite, note}"| L((Lieu))
  V -->|A_FAVORI| L
  L -->|APPARTIENT_A| C((Categorie))
  L -->|PROCHE_DE| L2((Lieu))
```

Une contrainte d'unicité sur `id` existe pour chaque label. Aucune donnée personnelle autre que le nom n'est copiée.

## Synchronisation

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant A as API
  participant M as MongoDB
  participant W as Worker
  participant G as Neo4j
  N->>A: POST /api/moi/visites
  A->>M: transaction : visite + opération sync (version n)
  M-->>A: validée
  A-->>N: 201
  loop toutes les 2 secondes
    W->>M: prendre le bail, lire les opérations dues
    W->>M: relire l'état actuel de l'entité
    W->>G: MERGE ou DELETE (transaction)
    alt réussite
      W->>M: etat = synced
    else opération fautive
      W->>M: etat = error, essai suivant dans 2, 4, 8… secondes
      Note over W,M: après 6 essais : etat = echec, les autres continuent
    else Neo4j arrêté
      W->>W: tout reste en attente, aucun essai compté
    end
  end
```

- **Pas de doublon** : `MERGE` et contraintes d'unicité ; l'opération recopie l'état actuel de MongoDB, donc la rejouer ne change rien.
- **Plusieurs API** : un bail de 30 secondes dans MongoDB laisse une seule instance traiter la file.
- **Suivi** : page Supervision (attente, retard, erreurs, relance) et `/api/metrics`.
- **Reconstruction** : bouton de la supervision ou `npm run import:graph`.

## Recommandation

Le score d'un lieu est une somme pondérée. **C'est un calcul à règles fixes, pas de l'apprentissage automatique.**

| Signal | Poids | Calcul |
| --- | --- | --- |
| Goûts | 30 % | notes données dans la même catégorie, et favoris |
| Visiteurs similaires (Neo4j) | 25 % | visiteurs qui ont aimé les mêmes lieux |
| Proximité (Neo4j et distance) | 15 % | lien `PROCHE_DE` avec un lieu aimé, ou moins de 5 km |
| Notes | 15 % | moyenne corrigée quand il y a peu de visites |
| Préférences | 15 % | catégories et villes choisies dans le profil |

Les lieux déjà visités sont exclus, puis les catégories sont alternées. Chaque proposition affiche ses raisons. Si Neo4j est arrêté, les autres signaux suffisent et l'interface le signale.

### Et l'apprentissage automatique ?

Il deviendrait utile avec de **vraies** visites, de l'ordre de plusieurs milliers. Une factorisation de matrice (visiteurs × lieux) remplacerait alors le signal « visiteurs similaires » : un traitement nocturne lirait `visites`, écrirait un score par couple dans MongoDB, et `recommandation.js` le lirait à la place du signal actuel. Il faudrait d'abord comparer les deux méthodes sur des visites gardées de côté. Avec des données simulées, cette comparaison n'aurait pas de sens.

## Sécurité

| Risque | Protection |
| --- | --- |
| Vol de mot de passe | scrypt avec sel, limite de tentatives par compte et par adresse |
| Vol de session | jeton court en mémoire, cookie `HttpOnly` et `SameSite=Strict`, rotation ; la réutilisation d'un ancien cookie ferme la session |
| Injection NoSQL | chaque champ est converti et validé ; un objet reçu à la place d'un texte est refusé |
| XSS | React échappe les textes, CSP sans script externe, liens limités à `http(s)` |
| CSRF | cookie `SameSite=Strict` et contrôle de l'en-tête `Origin` |
| Accès aux données des autres | l'identité vient de la session, jamais de la requête |
| Énumération de comptes | même réponse que l'adresse existe ou non (mot de passe oublié) |
| Fuite de secrets | variables d'environnement, fichiers ignorés par Git, jetons hachés en base |
