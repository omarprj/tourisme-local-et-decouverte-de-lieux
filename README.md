# Tourisme local et découverte de lieux

Socle de développement avec MongoDB shardé, une API Express, une interface React et une synchronisation des visites vers Neo4j.

## Application complète

L’application propose les écrans Visiteurs, Lieux, Catégories, Visites, Proximités et Dashboard.

Identifiants de démonstration :

- E-mail : `admin@tourisme.local`
- Mot de passe : `admin123`

Le jeu d'exemple initial est chargé au démarrage si la base ne contient pas encore de catégories. Pour ajouter le jeu synthétique reproductible (200 visiteurs, 100 lieux et 20 000 visites) sans effacer les autres données, lancez depuis `backend` :

```powershell
npm run seed:large
```

Le script est idempotent : il réutilise des identifiants fixes et peut être relancé sans dupliquer les documents synthétiques.

Le Dashboard accepte des filtres de période, ville et catégorie. Il permet aussi d'exporter les visites et statistiques en CSV.

## Démarrage

1. Créez un fichier `.env` à partir de `.env.example` et renseignez le mot de passe de votre instance Neo4j Desktop.
2. Depuis la racine, lancez `docker compose up --build`.
3. Ouvrez l’interface sur `http://localhost:5173`. L’API est disponible sur `http://localhost:3000/api`.

MongoDB est accessible via mongos sur `mongodb://localhost:27017/g08_tourisme`. Le script initialise un replica set de configuration, les deux replica sets de shards et les enregistre auprès de mongos.

Les services MongoDB ne sont pas publiés individuellement sur l’hôte. Seul mongos est exposé, et uniquement sur l’interface locale. Cette configuration est destinée au développement local, sans authentification MongoDB.

Le script active le sharding de `g08_tourisme`, mais ne shard aucune collection : les clés de shard doivent être choisies selon le modèle d’accès avant de distribuer les données.

## API actuellement fournie

- `GET /api/health` : état de l’API.
- `GET /api/lieux` : liste des lieux existants.
- `GET /api/visites?visiteurId=<id>` : visites d’un visiteur.
- `POST /api/visites` : crée une visite avec `visiteurId`, `lieuId`, `date` et `note`.
- `PATCH /api/visites/:id` : modifie uniquement `date` et/ou `note`.
- `DELETE /api/visites/:id` : supprime une visite.

Les collections `visiteurs` et `lieux` doivent contenir les documents référencés avant de pouvoir enregistrer une visite. Les modifications de visites et leur entrée `sync` sont écrites dans une transaction MongoDB. Le worker recalcule la relation `A_VISITE` à partir des visites MongoDB; si Neo4j est indisponible, l’opération reste en attente.

Les autres opérations métier décrites dans le cahier (gestion complète des visiteurs, lieux, catégories et proximités) restent à implémenter dans ce premier socle.
