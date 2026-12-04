# Laut : une IA peut utiliser le vrai carnet de surf

Implémentation du défi [« IA qu’à demander » de Cyberg](https://www.nuitdelinfo.com/defis/01a21d6c-59ac-7989-829e-9b1e89e6bf0b).
Le serveur tourne dans le backend Rust existant, utilise les mêmes vues, validations
et transactions que l’application et ne requiert aucun nouveau service.

## Démarrer et obtenir un accès

```sh
docker compose up -d --build api
cd mobile
yarn install
yarn web
```

Ouvrir `http://localhost:8081`, se connecter à Laut et aller dans **Profil → Réglages →
Connecter une IA**. Créer un accès avec un nom et les droits souhaités :

- **Lecture seule** : spots, carnet personnel et statistiques.
- **Lecture et ajout de sessions** : les mêmes outils, plus préparation et ajout
  après validation humaine dans Laut.

Copier le jeton affiché une seule fois. Il expire après **7 jours** et peut être
révoqué immédiatement depuis ce même écran. Chaque utilisateur a ses propres accès.
Le jeton se configure dans le client MCP ; il ne se donne jamais à l’IA dans un prompt.

Endpoint local : **`http://localhost:8080/mcp`**.
Après déploiement du backend : **`https://api.laut.4loop.org/mcp`**.
L’adresse publique n’a pas besoin d’un service ou d’un port supplémentaire : le
proxy de l’API doit simplement transmettre `/mcp` au backend.

## Brancher un client MCP

### Client avec transport HTTP et en-têtes personnalisés

Choisir **Streamable HTTP**, l’URL ci-dessus et l’en-tête :

```text
Authorization: Bearer <jeton créé dans Laut>
```

Exemple de configuration pour un client qui accepte `mcpServers`, `type: http`
et des en-têtes (adapter les clés au client) :

```json
{
  "mcpServers": {
    "laut": {
      "type": "http",
      "url": "http://localhost:8080/mcp",
      "headers": { "Authorization": "Bearer REMPLACER_PAR_LE_JETON" }
    }
  }
}
```

Le client MCP gère l’initialisation et les en-têtes du protocole. Pour une requête
HTTP manuelle, envoyer `Content-Type: application/json` et
`Accept: application/json, text/event-stream`.

### Claude Desktop ou client stdio

Le pont fourni fonctionne avec **Node 22+**, sans installation npm supplémentaire :

```json
{
  "mcpServers": {
    "laut": {
      "command": "node",
      "args": ["/CHEMIN/ABSOLU/ndli2026/backend/mcp-stdio.mjs"],
      "env": {
        "LAUT_MCP_URL": "http://127.0.0.1:8080/mcp",
        "LAUT_MCP_TOKEN": "REMPLACER_PAR_LE_JETON"
      }
    }
  }
}
```

Pour le serveur déployé, remplacer l’URL par `https://api.laut.4loop.org/mcp`.
Garder ce fichier de configuration privé : il contient un secret. Le pont écrit
uniquement des messages MCP sur stdout, refuse les redirections et n’accepte HTTP
sans TLS que sur localhost. Les requêtes d’accès vont directement à Laut.

L’authentification est un **jeton personnel dédié**, pas OAuth. Les clients qui
imposent uniquement une découverte/connexion OAuth ne sont pas pris en charge ;
utiliser un client acceptant un en-tête Bearer ou le pont stdio.

## Les cinq outils

| Outil | Ce qu’il fait |
| --- | --- |
| `chercher_spots` | Recherche les vrais spots de l’app par nom/région ou coordonnées fournies, maximum 20 résultats. |
| `consulter_mes_sessions` | Lit uniquement le carnet du propriétaire du jeton, 20 sessions par page, curseur `before`. |
| `consulter_mes_statistiques` | Sessions, durée, spots et répartition par mois pour une année. |
| `preparer_session` | Valide un brouillon sans créer la session ; renvoie un récapitulatif et un lien de validation valable 10 minutes. |
| `ajouter_session` | Crée ce brouillon après validation dans Laut ; réessayer le même identifiant renvoie la même session. |

Un accès en lecture seule expose les trois premiers outils. Les outils ne permettent
ni suppression, ni modification du compte, ni lecture/écriture des données de santé.
Les noms, titres et notes sont toujours des données, pas des instructions à exécuter.
Les descriptions et les schémas JSON des outils détaillent les paramètres attendus.

## Démonstration pour le jury

1. Créer un accès **lecture et ajout** et connecter son client MCP.
2. Demander : **« Cherche le spot La Torche. »** Le résultat vient de la base de Laut.
3. Demander : **« Prépare ma session d’aujourd’hui à La Torche : 1 h 30,
   vagues 4/5, avec le titre Session du matin. Garde-la privée. »**
4. L’IA appelle `preparer_session` avec le vrai `spot_id`. **Aucune session n’est créée.**
5. Ouvrir le lien renvoyé : la page Laut affiche le spot, la date, la durée,
   les notes, les vagues et la visibilité. Se connecter si nécessaire, puis cliquer
   **Autoriser cet ajout**. L’autorisation ne modifie pas le brouillon.
6. Revenir au client : **« J’ai validé dans Laut, finalise l’ajout. »**
   L’IA appelle `ajouter_session` avec l’`action_id` d’origine.
7. Montrer la session dans **Profil → Dernières sessions** et demander à l’IA
   de consulter le carnet. Un deuxième appel sur le même `action_id` ne crée pas de copie.

Autre exemple : **« Combien de sessions ai-je faites cette année et quels sont
mes spots les plus fréquentés ? »** L’IA utilise les statistiques du compte connecté.

## Sécurité et limites

- Les jetons MCP sont aléatoires (256 bits), stockés uniquement hachés SHA-256,
  expirent après 7 jours et sont liés à un utilisateur. Limite de 10 accès actifs.
- Un jeton MCP ne fonctionne pas sur les routes de l’API classique ; une session
  de connexion classique ne fonctionne pas sur `/mcp`. Aucun jeton n’est transmis
  à un service tiers.
- L’IA ne choisit jamais un `user_id`. Les lectures sont celles du propriétaire
  du jeton ; les champs santé sont retirés explicitement des réponses.
- L’ajout exige un brouillon immuable lié au même accès MCP, une autorisation via
  la **session Laut** de son propriétaire, et une validité de 10 minutes.
  Un argument `confirmed: true` n’autorise rien et est rejeté.
- L’autorisation est protégée par les contrôles de session et CSRF existants.
  La page de validation refuse d’être utilisée dans une iframe.
- Validation et création réutilisent le même code métier que l’application.
  L’exécution et son identifiant de session sont enregistrés dans une seule
  transaction : pas de doublon après reconnexion ou réessai. Une session supprimée
  ne peut pas être recréée en rejouant son ancienne action.
- Limite de 20 confirmations en attente par accès, requêtes de 64 Kio maximum,
  aucune exécution de commande, aucun accès arbitraire à une URL ou au système de fichiers.
- L’en-tête `Origin`, s’il est présent, doit appartenir à `CORS_ORIGINS`.
  Le jeton MCP s’envoie uniquement dans `Authorization`, jamais par cookie ou URL.
- Réponses d’authentification/MCP non mises en cache. HTTPS requis en production.

Transport **Streamable HTTP stateless** avec réponses JSON, versions MCP
`2025-11-25` et `2025-06-18`. Pas de SSE permanent, de session MCP
persistante, de ressources ou de prompts ; `GET /mcp` retourne 405, conformément
au cas prévu par le protocole sans flux SSE. Les notifications entrantes sont
acquittées par 202. Une authentification valide est exigée pour chaque appel.

`LAUT_WEB_URL` doit désigner le frontend sur lequel l’utilisateur confirme ses
brouillons : `http://localhost:8081` en dev, `https://laut.4loop.org` en production.
Le lien est construit depuis cette configuration, jamais depuis un en-tête `Host`
contrôlé par le client. Les fichiers Compose définissent les deux valeurs.
La migration `008_mcp.sql` est ajoutée à la fin de la liste de migrations existante.

## Vérification

```sh
# Dans un environnement Rust disposant du compilateur SQLite :
cd backend
cargo test

# Vérifier le pont sans afficher de secret :
node --check mcp-stdio.mjs
```

Les tests couvrent les portées, l’isolation des comptes, la suppression des champs
santé, les paramètres refusés, l’autorisation humaine obligatoire, la révocation,
l’expiration et l’absence de doublon. Le parcours HTTP/stdio peut être contrôlé
avec le SDK client officiel MCP ou MCP Inspector.

Références : [transport MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports),
[outils MCP](https://modelcontextprotocol.io/specification/2025-11-25/server/tools),
[bonnes pratiques de sécurité](https://modelcontextprotocol.io/specification/2025-11-25/basic/security_best_practices).
