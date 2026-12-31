# Déploiement

## Ressources

| Élément | Mémoire maximale |
| --- | --- |
| MongoDB : 9 membres à 768 Mo, `mongos` à 512 Mo | 7,3 Go |
| Neo4j | 1,5 Go |
| API, interface, sauvegarde, Caddy | 1 Go |

Prévoir un serveur Linux avec **12 Go de mémoire**, 4 cœurs et 40 Go de disque, et Docker Compose 2.24 ou plus récent. Ces limites se règlent dans `docker-compose.prod.yml`.

Tous les membres sont sur une seule machine : c'est une démonstration du sharding, pas une haute disponibilité. En production réelle, placer chaque membre d'un replica set sur une machine différente, ou utiliser un service géré (MongoDB Atlas, Neo4j Aura) en changeant `MONGODB_URI` et `NEO4J_URI`.

## Première mise en ligne

1. Faire pointer le DNS du domaine vers le serveur et ouvrir les ports 80 et 443 seulement.
2. Récupérer le code, puis créer les secrets :

   ```bash
   mkdir -p secrets && openssl rand -base64 756 > secrets/mongo-keyfile && chmod 600 secrets/mongo-keyfile
   cp .env.example .env.production && chmod 600 .env.production
   ```

3. Remplir `.env.production` : `APP_DOMAIN`, `APP_SECRET` (`openssl rand -hex 32`), `MONGO_ROOT_PASSWORD`, `MONGO_APP_PASSWORD` et `NEO4J_PASSWORD` (`openssl rand -hex 24`), `APP_ADMIN_EMAIL`, `APP_ADMIN_PASSWORD` (12 caractères au minimum) et `SMTP_URL`.
4. Démarrer :

   ```bash
   alias prod='docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.production'
   prod up -d --build
   prod ps
   ```

5. Vérifier `https://<domaine>/api/health/ready`, se connecter, puis changer le mot de passe dans « Mon profil ».

Le jeu de démonstration est facultatif : `prod exec backend npm run seed:large`. Ses visites sont simulées.

> Le fichier clé et les mots de passe MongoDB sont enregistrés au premier démarrage. Ne pas réutiliser les volumes créés par la configuration de développement, qui n'ont pas de compte.

## Développement et production

| | Développement (`docker-compose.yml`) | Production (avec `docker-compose.prod.yml`) |
| --- | --- | --- |
| Ports | base, API et interface sur `127.0.0.1` | 80 et 443 seulement |
| MongoDB | sans mot de passe | mots de passe et fichier clé |
| Neo4j | Neo4j Desktop | conteneur |
| HTTPS | non | Caddy, certificat automatique |
| Secrets faibles | avertissement | démarrage refusé |

## Mise à jour et retour arrière

```bash
prod exec sauvegarde node scripts/sauvegarder.js /sauvegardes/avant-mise-a-jour
git pull && prod up -d --build
```

Pour revenir en arrière : `git checkout <version précédente>`, puis `prod up -d --build`, et restaurer la sauvegarde si les données ont changé.

## Sauvegarde et restauration

- Une sauvegarde par jour dans `./sauvegardes`, gardée 14 jours. **La recopier hors du serveur**, dans un endroit chiffré : elle contient des données personnelles.
- Neo4j n'est pas sauvegardé : il se reconstruit depuis MongoDB.
- Restaurer (l'API doit être arrêtée) :

  ```bash
  prod stop backend
  prod run --rm sauvegarde node scripts/restaurer.js /sauvegardes/<dossier> --remplacer
  prod start backend
  ```

  Sans `--remplacer`, le script refuse d'écrire dans une base qui contient déjà des données. Les empreintes des fichiers sont vérifiées avant toute écriture. Le graphe se reconstruit ensuite seul, en une à deux minutes pour le jeu de démonstration.

## Surveillance

- `prod ps` : état des contrôles de santé. `prod logs -f backend` : journaux JSON, avec un identifiant par requête. Rotation à 5 fichiers de 10 Mo.
- Prometheus :

  ```yaml
  scrape_configs:
    - job_name: tourisme
      scheme: https
      metrics_path: /api/metrics
      authorization: { credentials: <METRICS_TOKEN> }
      static_configs: [{ targets: ["<domaine>"] }]
  ```

- À surveiller : réponse de `/api/health/ready`, opérations de synchronisation abandonnées ou en retard, espace disque.

## Intégration continue

`.github/workflows/ci.yml` lance, à chaque pull request et sur `main` : l'audit des dépendances, les tests unitaires, les tests d'intégration sur un vrai cluster shardé avec Neo4j, la compilation de l'interface et un démarrage complet de la pile de production. Une étiquette `v*` publie les images sur GitHub Container Registry.

## Mot de passe administrateur perdu

Mettre le nouveau dans `APP_ADMIN_PASSWORD`, puis `prod up -d backend` et `prod exec backend npm run admin:reinitialiser`.
