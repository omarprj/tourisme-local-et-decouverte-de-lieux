# Architecture

## Vue d'ensemble

```mermaid
flowchart LR
  N[Navigateur<br/>React] --> W[nginx<br/>interface]
  W -->|/api| A[API Express]
  A -->|lectures et écritures| M[mongos]
  M --> CF[(cfgRS<br/>3 membres)]
  M --> S1[(shard1RS<br/>3 membres)]
  M --> S2[(shard2RS<br/>3 membres)]
  A -->|worker de synchronisation| G[(Neo4j)]
  A -->|requêtes de graphe| G
```

MongoDB contient toutes les données. Neo4j n'en contient qu'une copie utile aux parcours : si elle est perdue, elle se reconstruit.

| Dossier | Rôle |
| --- | --- |
| `backend/src/routes` | adresses de l'API, validation, droits |
| `backend/src/services` | règles métier, comptes, synchronisation, découvertes |
| `backend/src/lib` | authentification, validation, journaux, métriques |
| `frontend/src/pages` | une page par fichier, chargée à la demande |
| `infra` | cluster local, initialisation MongoDB |

## Modèle MongoDB

```mermaid
erDiagram
  CATEGORIES ||--o{ LIEUX : classe
  VISITEURS ||--o{ VISITES : fait
  LIEUX ||--o{ VISITES : recoit
  LIEUX ||--o{ PROXIMITES : "lieuA, lieuB"
  UTILISATEURS ||--o{ SESSIONS : ouvre
  VISITEURS { string nom string email }
  LIEUX { string nom string ville objectId categorieId string description }
  VISITES { objectId visiteurId objectId lieuId date date int note }
  UTILISATEURS { string email string motDePasse string role bool actif }
```

S'y ajoutent `sync` (file d'opérations), `compteurs` et `meta` (état de la synchronisation).

Un **utilisateur** est un compte de connexion (un seul : l'administrateur). Un **visiteur** est une fiche métier : il ne se connecte pas.

Une base créée par une version précédente peut contenir d'autres collections et champs (favoris, avis, coordonnées, photos) : l'application ne les lit plus et ne les supprime pas.

### Sharding

Seule `visites` est partitionnée, avec `{ visiteurId: "hashed" }` : c'est la collection qui grossit, la clé a beaucoup de valeurs et le hachage équilibre les écritures. L'historique d'un visiteur ne lit qu'un shard. En contrepartie, les statistiques par lieu lisent les deux.

### Index principaux

| Collection | Index | Usage |
| --- | --- | --- |
| `visites` | `{visiteurId, date:-1}`, `{lieuId, note:-1}`, `{date:-1}`, `{visiteurId:"hashed"}` | historique, notes d'un lieu, périodes, sharding |
| `lieux` | `{ville, nom}`, `{categorieId}` | tri et filtres |
| `proximites` | `{lieuAId, lieuBId}` unique | une seule par paire |
| `sync` | `{etat, version}`, TTL 7 jours | file, historique |
| `sessions` | TTL | suppression automatique |

`npm run explain` mesure l'effet des deux index métier.

## Modèle Neo4j

```mermaid
flowchart LR
  V((Visiteur)) -->|"A_VISITE {nombreVisites, dateDerniereVisite, note}"| L((Lieu))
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
  N->>A: POST /api/visites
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
- **Suivi** : le Dashboard affiche les opérations en attente et la dernière synchronisation réussie.
- **Reprise** : automatique ; les opérations abandonnées sont relancées au redémarrage du backend.
- **Import** : `npm run import:graph`, rejouable sans doublon.

## Découvertes (Neo4j)

Des règles fixes, sans apprentissage automatique :

- **Lieux recommandés** : les lieux notés 4 ou 5 (note la plus récente) donnent des catégories appréciées ; les lieux non visités de ces catégories sont classés par nombre de lieux appréciés. La ville est un filtre facultatif. Avant d'être proposé, chaque lieu est vérifié dans MongoDB (il existe et n'a pas été visité).
- **Lieux proches** : un ou deux liens `PROCHE_DE`, sans doublon ni lieu de départ ; le nombre minimal de liens est affiché.
- **Lieux communs** : les visiteurs qui partagent au moins deux lieux distincts.
- **Comparaison** : les lieux communs aux historiques de deux visiteurs.

Tant que la file n'est pas vide, le Dashboard indique que les suggestions sont en attente de mise à jour, avec la date de la dernière synchronisation réussie.

## Sécurité

| Risque | Protection |
| --- | --- |
| Vol de mot de passe | scrypt avec sel, limite de tentatives par compte et par adresse |
| Vol de session | jeton court en mémoire, cookie `HttpOnly` et `SameSite=Strict`, rotation ; la réutilisation d'un ancien cookie ferme la session |
| Injection NoSQL | chaque champ est converti et validé ; un objet reçu à la place d'un texte est refusé |
| XSS | React échappe les textes, CSP sans script externe, liens limités à `http(s)` |
| CSRF | cookie `SameSite=Strict` et contrôle de l'en-tête `Origin` |
| Droits | un seul compte administrateur, aucune inscription publique |
| Fuite de secrets | variables d'environnement, fichiers ignorés par Git, jetons hachés en base |
