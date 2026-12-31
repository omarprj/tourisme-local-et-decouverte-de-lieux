# Audit et priorités

État du projet avant cette version (commit `74d4e7a`), problèmes trouvés et réponse apportée.

## Ce qui était déjà solide, et qui est conservé

- La séparation des rôles : MongoDB est la source de référence, Neo4j une projection reconstructible.
- L'outbox : la donnée métier et son opération `sync` sont écrites dans la même transaction.
- Le cluster shardé (clé `{ visiteurId: "hashed" }`), les index mesurés avec `explain`, la configuration Docker de développement.
- Les pages existantes, le scénario du cahier des charges et son test.

## Problèmes et réponses

| Priorité | Constat | Réponse |
| --- | --- | --- |
| **Critique** | Tout compte inscrit pouvait ajouter et modifier le catalogue, les visiteurs et les visites des autres | Rôles `admin` et `visiteur`, vérifiés par l'API sur chaque route |
| **Critique** | Le pilote `mongodb` installé avait une alerte de sécurité critique | Pilote mis à jour ; `npm audit` : 0 alerte |
| **Critique** | MongoDB sans mot de passe | Obligatoire en production : comptes, compte applicatif limité à sa base, fichier clé entre les membres. Facultatif en développement, où la base n'écoute que sur `127.0.0.1` |
| **Critique** | Mot de passe administrateur par défaut utilisable partout | L'API refuse de démarrer en production avec un secret faible ; avertissement affiché en développement |
| Importante | Une opération de synchronisation fautive bloquait toutes les suivantes | Essais espacés, mise à l'écart après 6 échecs, relance depuis la supervision |
| Importante | Jeton de longue durée lisible par JavaScript | Jeton de 15 minutes en mémoire, session dans un cookie `HttpOnly` renouvelée à chaque usage |
| Importante | Ni mot de passe oublié, ni vérification d'e-mail, ni modification du profil | Ajoutés, avec des jetons à usage unique stockés sous forme d'empreinte |
| Importante | Pas de protection CSRF, d'en-têtes de sécurité ni de limite de requêtes | `SameSite=Strict`, contrôle de l'origine, Helmet, CSP, limites par adresse et par compte |
| Importante | Aucune sauvegarde | Scripts de sauvegarde et de restauration avec contrôle d'intégrité |
| Importante | Pas d'espace personnel : favoris, historique, avis, signalements | Ajoutés |
| Moyenne | Recommandations fondées sur la seule catégorie | Score hybride expliqué (voir `ARCHITECTURE.md`) |
| Moyenne | Fiches sans photo ni horaires | 57 photos sous licence libre et informations OpenStreetMap |
| Moyenne | Listes complètes envoyées au navigateur, code chargé en un bloc | Recherche paginée, pages chargées à la demande, images différées |
| Moyenne | Pas de déploiement, de CI, de métriques | `docker-compose.prod.yml`, GitHub Actions, `/api/metrics`, journaux JSON |
| Optionnelle | Export PDF, notifications, partage, thème | Ajoutés |

## Changements de comportement à connaître

1. **Les anciens comptes « membre » deviennent « visiteur »** au premier démarrage. Ils ne modifient plus le catalogue ; ils gèrent leurs propres visites, favoris et avis. Un administrateur peut donner le rôle `admin` à un compte.
2. **Le compte administrateur est enregistré dans MongoDB** au premier démarrage. `APP_ADMIN_PASSWORD` ne sert ensuite plus qu'à `npm run admin:reinitialiser`.
3. Les photos, adresses et horaires sont ajoutés aux lieux existants seulement si ces champs sont vides.

## Ce qui n'est pas fait, et pourquoi

- **Apprentissage automatique** : les visites de démonstration sont simulées. Un modèle n'apprendrait que les règles du simulateur. Voir la fin d'`ARCHITECTURE.md`.
- **Photos pour tous les lieux** : 57 lieux sur 200. Les autres gardent une illustration, faute d'image libre vérifiée.
- **Tarifs** : aucune source libre et à jour n'a été trouvée. Le champ existe, il reste vide plutôt qu'inventé.
- **Redimensionnement d'images envoyées** : il n'y a pas d'envoi de fichier ; l'administrateur donne une adresse d'image.
