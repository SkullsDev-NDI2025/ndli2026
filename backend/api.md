# API surf — référence

API JSON du backend (`backend/`). Les photos de session sont prises en charge ; l’envoi de notifications push reste à ajouter.

- [Démarrer](#démarrer)
- [Conventions](#conventions)
- [Objets](#objets)
- [Endpoints](#endpoints) : [auth](#authentification) · [profil](#profil-me) · [feed](#feed) · [spots](#spots) · [sessions](#sessions) · [suivi santé](#suivi-santé) · [shakas et commentaires](#shakas-et-commentaires) · [utilisateurs](#utilisateurs-et-amis) · [stats](#statistiques-association)
- [Correspondance avec les écrans](#correspondance-avec-les-écrans)

## Démarrer

```sh
docker compose up -d --build     # API sur http://localhost:8080
curl localhost:8080/health       # {"ok":true}
docker compose down -v           # remet la base à zéro
```

- Sur un **téléphone physique**, `localhost` ne marche pas. Il faut l'IP du Mac sur le réseau local (ex. `http://192.168.1.20:8080`), à passer à l'app via `EXPO_PUBLIC_API_URL`.
- CORS : seules les origines listées dans `CORS_ORIGINS` peuvent appeler l'API depuis un navigateur. En dev, c'est l'app Expo web sur `http://localhost:8081`.
- Variables d'environnement du conteneur :

| Variable | Défaut | Rôle |
|---|---|---|
| `DATABASE_PATH` | `/data/surf.db` | fichier SQLite |
| `PORT` | `8080` | port HTTP |
| `WORKERS` | `4` | threads de traitement |
| `CORS_ORIGINS` | `http://localhost:8081` | origines web autorisées, séparées par des virgules |
| `COOKIE_SECURE` | `true` | attribut `Secure` du cookie de session. `docker-compose.yml` le passe à `false`, car le dev se fait en `http://`. Le laisser à `true` en production, derrière HTTPS. |
| `TTY_PUBLIC_URL` | `https://laut.4loop.org` | adresse du site affichée par la [version terminal](#version-terminal-curl) |
- La base SQLite est stockée dans le volume `data`. Les migrations (`backend/migrations/`) s'appliquent au démarrage.

## Conventions

### Authentification

Toutes les routes sauf `/health`, `/auth/register` et `/auth/login` exigent une session, valable 30 jours. Elle se transmet de deux façons selon le client.

**Mobile (iOS, Android) : jeton Bearer.** Le jeton est renvoyé dans le corps à l'inscription et à la connexion. L'app le garde dans SecureStore et l'envoie à chaque appel :

```
Authorization: Bearer <token>
```

**Web : cookie HttpOnly.** Le jeton n'est jamais exposé au JavaScript, donc une faille XSS ne permet pas de le voler.

- Envoyer `X-Auth-Mode: cookie` sur `/auth/register` et `/auth/login`. L'API pose alors le cookie `surf_session` (`HttpOnly; SameSite=Lax; Path=/`, plus `Secure` en production) et répond `{ "user": Me }`, **sans** `token`.
- Faire tous les appels avec `credentials: 'include'`.
- **Anti-CSRF :** quand la session vient du cookie, les requêtes `POST`, `PATCH` et `DELETE` doivent porter l'en-tête `X-Requested-With` (n'importe quelle valeur), sinon `403`. Un site tiers ne peut pas ajouter cet en-tête sans passer le contrôle CORS, qui ne laisse passer que `CORS_ORIGINS`.
- `POST /auth/logout` efface le cookie.
- En production, servir l'app web sur le **même site** que l'API (ex. `app.exemple.fr` et `api.exemple.fr`), sinon `SameSite=Lax` empêchera l'envoi du cookie.

Si les deux sont présents, le header `Authorization` l'emporte sur le cookie. Une session absente, invalide ou expirée renvoie `401`.

### Requêtes

- Le corps est du JSON. Un corps vide équivaut à `{}`. Taille maximale : 64 Ko.
- **Les champs inconnus sont refusés** (`400`), pour repérer les fautes de frappe.
- Un paramètre de query string vide équivaut à un paramètre absent.

### Mises à jour partielles (`PATCH`)

| Envoyé            | Effet                                                  |
| ----------------- | ------------------------------------------------------ |
| champ absent      | inchangé                                               |
| `"champ": valeur` | remplacé                                               |
| `"champ": null`   | effacé (seulement pour les champs marqués _effaçable_) |

Envoyer `null` sur un champ non effaçable (ex. `duration_min`) le laisse inchangé.

### Dates et heures

| Format       | Exemple                      | Utilisé pour                                                    |
| ------------ | ---------------------------- | --------------------------------------------------------------- |
| `YYYY-MM-DD` | `"2026-12-03"`               | `session_date`, `onset_date`                                    |
| `HH:MM`      | `"14:00"`                    | `start_time` : heure **locale** de début, saisie par le surfeur |
| ISO 8601 UTC | `"2026-12-03T20:51:38.214Z"` | `created_at`, `updated_at`, `*_at`                              |

« Aujourd'hui » est calculé en UTC côté serveur. Une date jusqu'à demain est acceptée, pour couvrir les décalages horaires. Pour éviter toute ambiguïté, l'app envoie de préférence sa date locale dans `session_date`.

### Pagination

Le feed et les listes de sessions renvoient **20 éléments**, du plus récent au plus ancien. Pour la page suivante, passer `?before=<id du dernier élément reçu>`. Une page de moins de 20 éléments est la dernière.

### Erreurs

Toutes les erreurs ont la même forme :

```json
{ "error": "duration_min must be between 1 and 1440" }
```

| Code  | Signification                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------- |
| `400` | Entrée invalide : JSON mal formé, champ inconnu, valeur hors limites. Le message dit lequel.                   |
| `401` | Jeton absent ou invalide, ou identifiants incorrects                                                           |
| `403` | Ressource visible mais action interdite (session d'un autre), ou consentement santé manquant                   |
| `404` | Ressource inexistante **ou invisible** pour l'utilisateur (une session privée d'un autre renvoie 404, pas 403) |
| `409` | Conflit : e-mail déjà inscrit, symptômes déjà signalés                                                         |
| `413` | Corps de plus de 64 Ko                                                                                         |
| `503` | Base momentanément occupée : réessayer                                                                         |

### Visibilité des sessions

Deux utilisateurs sont **amis** quand ils se suivent mutuellement. Un viewer voit une session si l'une de ces conditions est vraie :

- c'est la sienne ;
- elle est `public` ;
- elle est `friends` et son auteur a un **profil public** (`public_profile`) ;
- elle est `friends` et il est ami avec son auteur ;
- il y est tagué.

Une session `private` n'est visible que de son auteur (et des personnes taguées). Les deux premières règles valent aussi sans compte, dans la [version terminal](#version-terminal-curl).

**Champs réservés au propriétaire :** `water_dirty`, `water_dirty_revised_at`, `health_status`, `health_checked_at` et `health_reports` n'apparaissent que dans les réponses destinées à l'auteur de la session. Ils sont absents pour tous les autres.

## Objets

### Me

Profil complet de l'utilisateur connecté.

```json
{
  "id": 1,
  "email": "lea@ex.com",
  "display_name": "Léa Roux",
  "favorite_spot": {
    "id": 15,
    "name": "La Nord",
    "region": "Hossegor, Landes",
    "country": "FR",
    "lat": 43.672,
    "lon": -1.444
  },
  "last_spot": { "...": "Spot du dernier log, ou null" },
  "health_consent": true,
  "share_sessions": false,
  "public_profile": false,
  "onboarding_completed": true,
  "created_at": "2026-12-03T21:06:39.759Z"
}
```

`favorite_spot` et `last_spot` peuvent valoir `null`. L'écran Log préremplit le spot avec `last_spot`, à défaut `favorite_spot`.

### User

Profil public d'un autre utilisateur.

```json
{
  "id": 2,
  "display_name": "Tom Marchand",
  "i_follow": true,
  "follows_me": true
}
```

`i_follow && follows_me` signifie que vous êtes amis.

### Spot

```json
{
  "id": 15,
  "name": "La Nord",
  "region": "Hossegor, Landes",
  "country": "FR",
  "lat": 43.672,
  "lon": -1.444,
  "osm_ref": null
}
```

`osm_ref` vaut par exemple `"way/98874326"` pour un spot importé d’OpenStreetMap (migration `003`), et `null` pour les autres. Pour ces spots, la licence ODbL impose d’afficher « © les contributeurs OpenStreetMap ». L’objet OSM correspondant se trouve à `https://www.openstreetmap.org/<osm_ref>`.

`region` peut valoir `null`. `country` est un code ISO 3166-1 alpha-2. Les ids changent d'une installation à l'autre : ne jamais les coder en dur.

### Session

```json
{
  "id": 1,
  "user": { "id": 1, "display_name": "Léa Roux" },
  "spot": {
    "id": 15,
    "name": "La Nord",
    "region": "Hossegor, Landes",
    "country": "FR",
    "lat": 43.672,
    "lon": -1.444
  },
  "title": "Session de l'après-midi à La Nord",
  "session_date": "2026-12-03",
  "start_time": "14:00",
  "duration_min": 90,
  "notes": "Sets réguliers sur le pic de droite.",
  "crowd": "ok",
  "wave_quality": 4,
  "conditions": {
    "swell_height_m": 1.4,
    "swell_period_s": 11.0,
    "swell_direction_deg": 290.0,
    "wind_speed_kmh": 12.0,
    "wind_direction_deg": 90.0,
    "water_temp_c": 13.0,
    "air_temp_c": 11.0
  },
  "visibility": "friends",
  "tagged": [{ "id": 2, "display_name": "Tom Marchand" }],
  "shakas": {
    "count": 3,
    "mine": false,
    "recent": [{ "id": 2, "display_name": "Tom Marchand" }]
  },
  "comment_count": 2,
  "created_at": "2026-12-03T21:06:40.010Z",
  "updated_at": "2026-12-03T21:06:40.120Z",

  "water_dirty": false,
  "water_dirty_revised_at": null,
  "health_status": null,
  "health_checked_at": null,
  "health_reports": []
}
```

| Champ                    | Type                                      | Notes                                                                                                           |
| ------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `title`                  | string \| null                            | ≤ 80 caractères                                                                                                 |
| `start_time`             | `"HH:MM"` \| null                         | heure locale                                                                                                    |
| `duration_min`           | int                                       | 1 à 1440                                                                                                        |
| `notes`                  | string \| null                            | la « Description » de la maquette, ≤ 2000 caractères                                                            |
| `crowd`                  | `"calm"` \| `"ok"` \| `"crowded"` \| null | Calme / Ça va / Bondé                                                                                           |
| `wave_quality`           | 1 à 5 \| null                             | Plat, Petit, Correct, Bien, Épique                                                                              |
| `conditions`             | objet \| null                             | `null` si aucune valeur relevée, sinon les 7 clés, chacune nullable. Voir [Conditions](#conditions-open-meteo). |
| `visibility`             | `"public"` \| `"friends"` \| `"private"`  | défaut `"friends"`                                                                                              |
| `tagged`                 | User[] (sans `i_follow`/`follows_me`)     | triés par nom                                                                                                   |
| `shakas`                 | objet                                     | `count` = total, `mine` = j'en ai mis un, `recent` = les 3 plus récents                                         |
| `water_dirty`            | bool \| null                              | **propriétaire seulement**                                                                                      |
| `water_dirty_revised_at` | timestamp \| null                         | **propriétaire seulement** ; renseigné quand `water_dirty` est corrigé après coup                               |
| `health_status`          | `"ok"` \| `"issue"` \| null               | **propriétaire seulement** ; `null` = pas encore répondu au suivi santé                                         |
| `health_checked_at`      | timestamp \| null                         | **propriétaire seulement**                                                                                      |
| `health_reports`         | HealthReport[]                            | **propriétaire seulement**                                                                                      |

Les sessions vides correspondent à un avis pas encore donné. L'app peut alors afficher « Donner mon avis ».

### HealthReport

```json
{
  "id": 1,
  "symptoms": ["gastro", "ear"],
  "onset_date": "2026-12-04",
  "notes": null,
  "created_at": "2026-12-04T09:12:00.000Z"
}
```

Valeurs de `symptoms` (liste provisoire, en attente du protocole de l'association) : `gastro`, `ear`, `eye`, `skin`, `respiratory`, `fever`, `other`.

### Comment

```json
{
  "id": 1,
  "user": { "id": 2, "display_name": "Tom Marchand" },
  "body": "Belle session !",
  "created_at": "2026-12-03T21:06:40.191Z",
  "can_delete": true
}
```

`can_delete` vaut `true` pour l'auteur du commentaire et pour le propriétaire de la session.

### Conditions (Open-Meteo)

L'app récupère la météo elle-même sur Open-Meteo et envoie un relevé au moment du log. Le backend n'appelle jamais Internet. Toutes les valeurs sont facultatives.

| Champ                 | Plage acceptée | Source Open-Meteo suggérée                        |
| --------------------- | -------------- | ------------------------------------------------- |
| `swell_height_m`      | 0 à 30         | Marine API : `swell_wave_height`                  |
| `swell_period_s`      | 0 à 30         | Marine API : `swell_wave_period`                  |
| `swell_direction_deg` | 0 à 360        | Marine API : `swell_wave_direction`               |
| `wind_speed_kmh`      | 0 à 300        | Forecast API : `wind_speed_10m` (km/h par défaut) |
| `wind_direction_deg`  | 0 à 360        | Forecast API : `wind_direction_10m`               |
| `water_temp_c`        | -2 à 40        | Marine API : `sea_surface_temperature`            |
| `air_temp_c`          | -50 à 60       | Forecast API : `temperature_2m`                   |

## Endpoints

### Vue d'ensemble

| Méthode | Route                          | Auth | Réponse                 |
| ------- | ------------------------------ | ---- | ----------------------- |
| GET     | `/health`                      | non  | `{"ok":true}`           |
| POST    | `/auth/register`               | non  | 201 `{token, user: Me}` |
| POST    | `/auth/login`                  | non  | 200 `{token, user: Me}` |
| POST    | `/auth/logout`                 | oui  | 204                     |
| GET     | `/me`                          | oui  | Me                      |
| PATCH   | `/me`                          | oui  | Me                      |
| DELETE  | `/me`                          | oui  | 204                     |
| GET     | `/me/following`                | oui  | User[]                  |
| GET     | `/me/stats`                    | oui  | Stats                   |
| GET     | `/me/sessions`                 | oui  | Session[]               |
| GET     | `/me/health-checks`            | oui  | Session[]               |
| GET     | `/feed`                        | oui  | Session[]               |
| GET     | `/spots`                       | oui  | Spot[]                  |
| POST    | `/spots`                       | oui  | 201 Spot                |
| GET     | `/spots/:id`                   | oui  | Spot + `last_7_days`    |
| POST    | `/sessions`                    | oui  | 201 Session             |
| GET     | `/sessions/:id`                | oui  | Session                 |
| PATCH   | `/sessions/:id`                | oui  | Session                 |
| DELETE  | `/sessions/:id`                | oui  | 204                     |
| POST    | `/sessions/:id/health-check`   | oui  | Session                 |
| POST    | `/sessions/:id/health-reports` | oui  | 201 Session             |
| POST    | `/sessions/:id/shaka`          | oui  | Shakas                  |
| DELETE  | `/sessions/:id/shaka`          | oui  | Shakas                  |
| GET     | `/sessions/:id/comments`       | oui  | Comment[]               |
| POST    | `/sessions/:id/comments`       | oui  | 201 Comment             |
| DELETE  | `/comments/:id`                | oui  | 204                     |
| GET     | `/users`                       | oui  | User[]                  |
| GET     | `/users/:id`                   | oui  | User                    |
| GET     | `/users/:id/sessions`          | oui  | Session[]               |
| POST    | `/users/:id/follow`            | oui  | User                    |
| DELETE  | `/users/:id/follow`            | oui  | 204                     |
| GET     | `/stats/spots`                 | oui  | SpotStats[]             |

### Authentification

#### `POST /auth/register`

```json
{
  "email": "lea@ex.com",
  "password": "password1",
  "display_name": "Léa Roux",
  "health_consent": true
}
```

| Champ            | Règle                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`          | obligatoire, normalisé en minuscules                                                                                                                                            |
| `password`       | obligatoire, 8 caractères minimum, 72 octets maximum                                                                                                                            |
| `display_name`   | obligatoire, 1 à 50 caractères                                                                                                                                                  |
| `health_consent` | facultatif, défaut `false`. Consentement explicite au traitement des données de santé, demandé séparément au signalement d’un symptôme. Sans lui, le suivi santé est désactivé. |

`201` renvoie `{ "token": "…", "user": Me }`, ou `{ "user": Me }` avec le cookie `surf_session` en mode web (`X-Auth-Mode: cookie`). `409` si l'e-mail est déjà inscrit.

#### `POST /auth/login`

```json
{ "email": "lea@ex.com", "password": "password1" }
```

`200` renvoie `{ "token": "…", "user": Me }`, ou `{ "user": Me }` avec le cookie en mode web. `401` si les identifiants sont incorrects ; le message ne dit pas si c'est l'e-mail ou le mot de passe.

#### `POST /auth/logout`

Révoque le jeton utilisé et, en mode web, efface le cookie. `204`.

### Profil (`/me`)

#### `GET /me`

Renvoie [Me](#me).

#### `PATCH /me`

```json
{ "display_name": "Léa", "favorite_spot_id": 15, "health_consent": true }
```

| Champ              | Notes                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| `display_name`     | 1 à 50 caractères                                                          |
| `favorite_spot_id` | _effaçable_ : `null` retire le spot favori. `400` si le spot n'existe pas. |
| `health_consent`   | `true` donne le consentement, `false` le retire                            |
| `share_sessions` | Partage des sessions dans les statistiques anonymes de l’association. Indépendant de `health_consent`, désactivé par défaut ; `false` retire les sessions des agrégats. |
| `public_profile` | Profil public : ses sessions `friends` deviennent visibles de tous, même sans compte. Désactivé par défaut. Sans lien avec `share_sessions`. |
| `onboarding_completed` | `true` termine l’onboarding, à condition d’avoir un spot favori. Le choix de partage peut rester `false`. |

Renvoie Me.

Les nouveaux comptes commencent avec `onboarding_completed: false`. Après l’inscription, enregistrer le spot favori, puis envoyer le choix `share_sessions` et `onboarding_completed: true`. `GET /me` permet de reprendre ce parcours sur un autre appareil. Les comptes antérieurs à la migration 004 conservent leur accès à l’app sans refaire l’onboarding ; aucun accord de partage ne leur est ajouté.

#### `DELETE /me`

Supprime le compte et, en cascade, ses sessions, ses données de santé, ses shakas et ses commentaires (droit à l'effacement). `204`.

#### `GET /me/following`

Utilisateurs que je suis, triés par nom. User[].

#### `GET /me/stats?year=2026`

« Ta saison » du Profil. `year` vaut l'année en cours par défaut.

```json
{
  "year": 2026,
  "sessions": 48,
  "minutes": 4260,
  "spots": 9,
  "by_month": [2, 3, 5, 4, 6, 4, 5, 6, 4, 3, 4, 2],
  "top_spots": [{ "spot": { "...": "Spot" }, "sessions": 21 }]
}
```

`by_month` contient 12 entrées, de janvier à décembre. `top_spots` liste au plus 5 spots, par nombre de sessions.

#### `GET /me/sessions?before=<id>`

Mes sessions, paginées. Session[].

### Feed

#### `GET /feed?before=<id>`

Contient mes sessions, celles des gens que je suis et celles où je suis tagué, selon les [règles de visibilité](#visibilité-des-sessions). Paginé, Session[].

### Spots

#### `GET /spots?q=&lat=&lon=&limit=`

| Paramètre    | Notes                                                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `q`          | recherche dans le nom **et** la région, sans tenir compte de la casse ni des accents (`cote` trouve « Côte des Basques », `hossegor` trouve « La Nord ») |
| `lat`, `lon` | à fournir ensemble : trie par distance et ajoute `distance_km` à chaque spot                                                                             |
| `limit`      | défaut 50, maximum 100                                                                                                                                   |

Sans `lat`/`lon`, le tri est alphabétique.

```json
[
  {
    "id": 15,
    "name": "La Nord",
    "region": "Hossegor, Landes",
    "country": "FR",
    "lat": 43.672,
    "lon": -1.444,
    "distance_km": 0.4
  }
]
```

#### `GET /spots/:id`

Le spot, avec les avis des surfeurs sur les 7 derniers jours :

```json
{
  "id": 15,
  "name": "La Nord",
  "region": "Hossegor, Landes",
  "country": "FR",
  "lat": 43.672,
  "lon": -1.444,
  "last_7_days": {
    "sessions": 12,
    "avg_wave_quality": 3.8,
    "crowd": { "calm": 2, "ok": 7, "crowded": 3 }
  }
}
```

La qualité de l'eau n'y figure pas volontairement : elle n'est publiée qu'agrégée, pour l'association. `avg_wave_quality` vaut `null` sans avis.

#### `POST /spots`

```json
{
  "name": "Le Penon",
  "region": "Seignosse, Landes",
  "country": "FR",
  "lat": 43.71,
  "lon": -1.44
}
```

`name` : 1 à 100 caractères. `region` : facultatif, 100 caractères maximum. `country` : 2 lettres. `lat` : -90 à 90. `lon` : -180 à 180. Renvoie `201` avec le Spot.

### Sessions

#### `POST /sessions`

Enregistre une session (étapes 1 et 2 du Log). Seul `duration_min` est obligatoire.

```json
{
  "spot_id": 15,
  "session_date": "2026-12-03",
  "start_time": "14:00",
  "duration_min": 90,
  "title": "Session de l'après-midi à La Nord",
  "notes": "Sets réguliers sur le pic de droite.",
  "tagged_user_ids": [2],
  "conditions": {
    "swell_height_m": 1.4,
    "swell_period_s": 11,
    "wind_speed_kmh": 12,
    "water_temp_c": 13
  },
  "visibility": "friends",
  "crowd": "ok",
  "wave_quality": 4,
  "water_dirty": false
}
```

| Champ                                  | Défaut                              | Règle                                                      |
| -------------------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| `spot_id`                              | dernier spot loggé, sinon le favori | `400` si aucun des deux n'existe ou si le spot est inconnu |
| `session_date`                         | aujourd'hui (UTC)                   | date valide, pas dans le futur                             |
| `start_time`                           | `null`                              | `"HH:MM"`                                                  |
| `duration_min`                         | obligatoire                         | 1 à 1440                                                   |
| `title`                                | `null`                              | ≤ 80 caractères ; une chaîne vide vaut `null`              |
| `notes`                                | `null`                              | ≤ 2000 caractères ; une chaîne vide vaut `null`            |
| `tagged_user_ids`                      | `[]`                                | 20 maximum, **amis uniquement** (`400` sinon)              |
| `conditions`                           | `null`                              | voir [Conditions](#conditions-open-meteo)                  |
| `visibility`                           | `"friends"`                         |                                                            |
| `crowd`, `wave_quality`, `water_dirty` | `null`                              | souvent envoyés plus tard, à l'étape 3 (voir ci-dessous)   |

Renvoie `201` avec la Session.

#### `GET /sessions/:id`

Renvoie la Session, ou `404` si elle n'existe pas ou n'est pas visible.

#### `PATCH /sessions/:id`

Réservé au propriétaire : `403` si la session est visible mais pas à soi, `404` sinon. Mêmes champs que la création. Sont _effaçables_ : `start_time`, `title`, `notes`, `crowd`, `wave_quality`, `water_dirty`, `conditions`.

- `conditions` **remplace l'objet entier** : une clé omise devient `null`.
- `tagged_user_ids` **remplace la liste entière** : `[]` retire tous les tags.

Cas d'usage :

```jsonc
// Log, étape 3 : avis envoyé tout de suite ou "plus tard"
{ "crowd": "ok", "wave_quality": 4 }

// Détail de ma session : "Signaler un incident sur l'eau"
{ "water_dirty": true }
```

Quand `water_dirty` change de valeur, `water_dirty_revised_at` est horodaté. Les statistiques distinguent ainsi les corrections faites après coup.

Renvoie la Session.

#### `DELETE /sessions/:id`

Réservé au propriétaire. `204`.

### Suivi santé

Ces routes alimentent la carte « Santocha, hier : tout va bien ? » du Profil. **Elles exigent le consentement santé** (`health_consent`), sinon `403`.

Enregistrer « tout va bien » compte autant que signaler un symptôme : sans cette réponse, les statistiques ne peuvent pas distinguer « pas malade » de « pas répondu ».

#### `GET /me/health-checks`

Liste mes sessions datées d'**1 à 3 jours** auxquelles je n'ai pas encore répondu, des plus récentes aux plus anciennes. La liste est vide sans consentement. Session[].

#### `POST /sessions/:id/health-check`

Bouton « Tout va bien ».

```json
{ "status": "ok" }
```

`health_status` passe à `"ok"`. Renvoie `409` si des symptômes ont déjà été signalés pour cette session. Renvoie la Session.

#### `POST /sessions/:id/health-reports`

Bouton « Signaler ».

```json
{
  "symptoms": ["gastro", "ear"],
  "onset_date": "2026-12-04",
  "notes": "Depuis le lendemain matin"
}
```

| Champ        | Règle                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `symptoms`   | au moins une valeur parmi `gastro`, `ear`, `eye`, `skin`, `respiratory`, `fever`, `other` ; les doublons sont ignorés |
| `onset_date` | entre la date de la session et aujourd'hui                                                                            |
| `notes`      | facultatif, ≤ 2000 caractères                                                                                         |

`health_status` passe à `"issue"`. On peut ajouter plusieurs déclarations à une même session. Renvoie `201` avec la Session.

### Shakas et commentaires

Il faut pouvoir voir la session, sinon `404`.

#### `POST /sessions/:id/shaka` · `DELETE /sessions/:id/shaka`

Ajoute ou retire mon shaka. Les deux appels sont sans effet s'ils sont répétés. Impossible sur sa propre session (`400`).

```json
{
  "count": 4,
  "mine": true,
  "recent": [{ "id": 2, "display_name": "Tom Marchand" }],
  "terminal": 1
}
```

`recent` contient au plus 3 personnes, de quoi afficher « Shakas de Tom, Inès et Hugo » ou « Toi et 3 autres ». `count` inclut les `terminal` shakas envoyés sans compte depuis la [version terminal](#version-terminal-curl).

#### `GET /sessions/:id/comments`

Comment[], du plus ancien au plus récent.

#### `POST /sessions/:id/comments`

```json
{ "body": "Belle session !" }
```

`body` : 1 à 1000 caractères. Renvoie `201` avec le Comment.

#### `DELETE /comments/:id`

Autorisé à l'auteur du commentaire et au propriétaire de la session (`403` sinon). `204`.

### Utilisateurs et amis

#### `GET /users?q=`

Recherche par nom, insensible à la casse pour les lettres non accentuées. Exclut soi-même. 20 résultats maximum. User[].

#### `GET /users/:id`

Renvoie le User.

#### `GET /users/:id/sessions?before=<id>`

Sessions de cet utilisateur visibles par moi, paginées. Session[].

#### `POST /users/:id/follow` · `DELETE /users/:id/follow`

Suivre ou ne plus suivre quelqu'un. Il devient ami quand il me suit aussi. `POST` renvoie le User (`400` sur soi-même, `404` si l'utilisateur est inconnu). `DELETE` renvoie `204`.

### Statistiques (association)

#### `GET /stats/spots`

Agrégats par spot et par mois, du plus récent au plus ancien. **k-anonymat :** un groupe (spot, mois) n'apparaît qu'à partir de **5 surfeurs distincts**.

Seules les sessions des utilisateurs ayant activé `share_sessions` sont incluses. Le seuil de 5 surfeurs est calculé après ce filtre.

```json
[
  {
    "spot_id": 15,
    "spot_name": "La Nord",
    "spot_region": "Hossegor, Landes",
    "month": "2026-12",
    "sessions": 42,
    "surfers": 17,
    "dirty_water_reports": 6,
    "health_answered": 30,
    "sessions_with_symptoms": 4
  }
]
```

Le taux de symptômes se calcule sur les sessions où le surfeur a répondu : `sessions_with_symptoms / health_answered`.

## Correspondance avec les écrans

| Écran (canvas « App surf : design ») | Appels                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| Feed : en-tête et carte météo        | `GET /me` (`favorite_spot`), puis Open-Meteo côté app                               |
| Feed : « Tes potes à l'eau »         | `GET /feed`, `POST/DELETE /sessions/:id/shaka`                                      |
| Météo du spot                        | `GET /spots/:id`, `GET /spots?lat=&lon=` (« Autour de… »), Open-Meteo               |
| Log 1 : durée, chips spot et date    | `GET /me` (`last_spot` sinon `favorite_spot`), `GET /spots?q=` pour changer de spot |
| Log 2 : titre, potes, description    | `GET /me/following` (amis : `follows_me`), puis `POST /sessions` avec `conditions`  |
| Log 3 : avis sur le spot             | `PATCH /sessions/:id` avec `crowd` et `wave_quality`                                |
| Profil : en-tête et « Ta saison »    | `GET /me`, `GET /me/stats`                                                          |
| Profil : « hier, tout va bien ? »    | `GET /me/health-checks`, puis `POST …/health-check` ou `POST …/health-reports`      |
| Profil : dernières sessions          | `GET /me/sessions`                                                                  |
| Ma session                           | `GET /sessions/:id`, `PATCH` (Modifier, incident sur l'eau), `GET …/comments`       |
| Session d'un pote                    | `GET /sessions/:id`, shaka, `GET/POST …/comments`                                   |

**Pas encore pris en charge :** envoi push (APNs/FCM/Expo). La cloche et le centre de notifications internes sont disponibles.

## Version terminal (curl)

Le site répond en texte de 80 colonnes (UTF-8, couleurs ANSI) aux clients en ligne de commande. Le backend sert ces écrans sous `/tty/...`, à partir des mêmes vues que l'API JSON, sans authentification et sans jamais montrer la qualité de l'eau ni la santé d'une session.

| Commande | Écran |
|---|---|
| `GET /` | Accueil : animation (surfeur), puis nom, propos et commandes. `?anim=0` coupe l'animation |
| `GET /welcome` | Pourquoi Laut (écran d'onboarding) |
| `GET /feed?before=<id>` | Sessions publiques récentes (`public`, ou d'un profil public) |
| `GET /sessions/:id` | Session publique (404 sinon) |
| `POST /sessions/:id/shaka` | Shaka anonyme, compté dans l'app. Un par minute, par session et par adresse IP (429 sinon) |
| `GET /spots?q=` · `GET /spots/:id` | Spots, fiche spot sur 7 jours |
| `GET /stats` | Agrégats k-anonymes de `GET /stats/spots` |
| `GET /help` | Commandes et exemples |

`TTY_PUBLIC_URL` (défaut `https://laut.4loop.org`) est l'adresse affichée dans les commandes à copier.

L'animation est envoyée image par image : la réponse a un `Content-Length` et l'en-tête `X-Accel-Buffering: no`. Elle dure environ 5,5 s. L'écran fixe part en premier, puis l'animation se joue sur l'écran alternatif du terminal, qui réaffiche l'écran fixe à la fin.

**Routage :** le reverse proxy du site web envoie les clients en ligne de commande vers le backend, et les navigateurs vers le site normal. Avec nginx (ou Nginx Proxy Manager, onglet *Advanced* de l'hôte du site web) :

```nginx
set $tty 0;
if ($http_user_agent ~* "^(curl|wget|httpie|xh)/") { set $tty 1; }
if ($http_accept ~* "text/html") { set $tty 0; }
if ($tty) { rewrite ^ /__tty$uri last; }

location /__tty/ {
    internal;
    # Résolution à la requête : un backend injoignable au démarrage ne fait pas tomber tout l'hôte.
    resolver 127.0.0.11 valid=30s;
    set $tty_backend http://<backend>:8080;
    rewrite ^/__tty/(.*)$ /tty/$1 break;
    proxy_pass $tty_backend;
    proxy_buffering off;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

`<backend>` est le même nom d'hôte (ou la même IP) que dans l'hôte proxy de l'API. `127.0.0.11` est le DNS interne de Docker ; si le proxy ne tourne pas dans Docker, mettre une IP à la place du nom et retirer `resolver`.

Derrière Cloudflare, le backend lit l'adresse du client dans `CF-Connecting-IP` (sinon `X-Real-IP`).

## Notifications internes

Toutes ces routes exigent une session et ne renvoient que les notifications du destinataire.
Le transport Bearer ou cookie HttpOnly et la protection CSRF sont les mêmes que pour les autres routes.

| Méthode | Route | Réponse |
| --- | --- | --- |
| GET | `/me/notifications?before=<id>` | `{items, unread_count, next_before}` (30 éléments maximum) |
| GET | `/me/notifications/unread-count` | `{unread_count}` |
| PATCH | `/me/notifications/:id/read` | 204, idempotent ; 404 pour une notification inaccessible |
| POST | `/me/notifications/read-all` | Corps `{through_id: <dernier_id_affiché>}`, réponse 204 |

Une notification contient `id`, `kind` (`shaka`, `comment`, `tag`, `health_reminder`, `follow`),
`actor` (`{id, display_name}` ou null), `session_id`, `spot_name`, `session_date`,
`reminder_hours` (24/48 ou null), `created_at` et `read_at` (null = non lue).
`next_before` vaut null en fin de pagination. `unread_count` compte aussi les éléments
hors de la page actuelle. `through_id` empêche « tout marquer comme lu » d’acquitter
une notification arrivée après l’affichage.

Les shakas, commentaires et nouveaux tags créent leur notification dans la même
transaction, sans auto-notification ni doublon lors d’une requête répétée.
Le retrait d’un shaka/tag, la suppression d’un commentaire, d’une session ou du
compte concerné nettoient les notifications associées. Les tags inchangés lors
d’une modification conservent leur état de lecture. La visibilité des sessions
est revérifiée à chaque lecture.

Les rappels santé sont créés **à la consultation de la cloche ou de la liste**,
avec consentement actif et sans réponse santé, selon la fenêtre existante de
`/me/health-checks` : J+1 (24), puis J+2/J+3 (48), en jours calendaires UTC.
Ce sont des repères de jours, pas un envoi chronométré à l’heure exacte de fin
de session. Seul le rappel actuel reste visible ; celui à 48 remplace celui à 24.
Une réponse santé ou le retrait du consentement supprime les rappels. Aucune
information de santé n’est communiquée aux autres utilisateurs.

La migration `005_notifications.sql` ajoute la table, les index et les triggers.
Elle n’importe pas d’anciennes réactions. Le compteur se recharge quand le Feed
reprend le focus et lors d’une actualisation manuelle. L’envoi push et les jetons
d’appareil ne font pas partie de cette implémentation.


Un nouveau suivi crée une notification `follow` pour la personne suivie, sans
attendre que le suivi soit réciproque. `session_id`, `spot_name` et `session_date`
sont null pour ce type ; `actor` contient la personne qui suit. Une requête répétée
n’ajoute aucun doublon et ne réinitialise pas la lecture. Ne plus suivre supprime
la notification correspondante. La migration `006_follow_notifications.sql`
préserve les notifications déjà enregistrées, leurs identifiants et `read_at`.
La notification ouvre `/friends?user=<actor.id>`, où le destinataire peut suivre aussi.


## Accès IA et MCP

Le endpoint `/mcp` utilise MCP Streamable HTTP avec ses propres jetons et son propre
format JSON-RPC ; il n’utilise pas les cookies de connexion. Voir [le guide MCP](../docs/MCP.md).
Les endpoints de gestion suivants utilisent exclusivement la session normale de
l’utilisateur et sa protection CSRF habituelle :

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/me/mcp-tokens` | Liste les accès actifs, sans leur secret. |
| POST | `/me/mcp-tokens` | `{name, allow_write?: false}` ; crée un accès de 7 jours. Réponse 201 `{token, access}` ; secret affiché une seule fois. |
| DELETE | `/me/mcp-tokens/:id` | Révoque son accès et supprime ses brouillons associés ; 204. |
| GET | `/me/mcp-actions/:id` | Récapitulatif d’un brouillon appartenant au compte connecté, dates et état de validation/exécution. |
| POST | `/me/mcp-actions/:id/approve` | Autorise ce brouillon immuable encore valide, sans créer la session. |

`ajouter_session` crée ensuite la session et mémorise son ID de façon atomique.
Une répétition retourne la même session. La visibilité par défaut est `private`.
Les données de santé ne sont jamais exposées aux outils MCP.

### Signalements d’incident (maquette décembre 2026)

- `POST /sessions/:id/incidents` : propriétaire seulement. Corps :
  `request_key` (1–80 caractères, même clé lors d’un réessai),
  `categories` (`water`, `odor`, `waste`, `foam`, `discharge`, `algae`),
  `notes` (facultatif, 1000 caractères), `contact_allowed` (booléen),
  `share_identity: true` (accord donné lors de l’envoi),
  `symptoms` (liste habituelle, facultative), `onset_date` (si symptômes),
  `health_consent: true` obligatoire si des symptômes sont joints.
  Au moins une catégorie ou un symptôme. Réponse 201, ou 200 pour un réessai identique ;
  409 si la clé est réutilisée avec un contenu différent. L’incident et son éventuel
  rapport santé sont enregistrés dans une seule transaction. Ce consentement santé
  ponctuel n’active pas le suivi santé global du compte.
- `GET /incidents/:id` : récapitulatif privé pour le propriétaire, avec le contexte
  partagé figé au moment de l’envoi (spot, date, heure et identité).
- `GET /association/incidents?after=ID` : lecture réservée à l’association par
  `Authorization: Bearer <LAUT_ASSOCIATION_TOKEN>`. Secret serveur distinct, minimum
  32 caractères, à définir dans l’environnement Compose. Sans configuration : 503 ;
  les sessions ordinaires et les jetons MCP sont refusés. Pagination : 10 éléments,
  `items` et `next_after`. L’e-mail est absent sans accord de contact ; seuls les
  symptômes explicitement joints à cet incident sont inclus. Ne pas exposer ce
  secret dans une variable `EXPO_PUBLIC_*` ni dans l’application.

Les incidents ne sont jamais ajoutés au feed ni aux outils MCP. Leur suppression
suit celle de la session/du compte. Le stockage utilise `009_incidents.sql`.
Aucun envoi d’e-mail automatique ni upload d’image : les photos restent reportées.

### Photos de session

- `GET /sessions/:id/photos` : mêmes règles de visibilité que la session. Retourne un tableau de `{id, url, width, height, byte_size}`. `url` est un lien S3 signé valable 5 minutes ; recharger cette route pour le renouveler. Réponse `Cache-Control: no-store`.
- `POST /sessions/:id/photos` : propriétaire uniquement. JSON `{ "request_key": "identifiant-stable-8-a-80-caracteres", "data": "JPEG-en-base64-sans-prefixe-data-URI" }`. Retourne la photo créée (201), ou la même photo (200) si cette clé et ces octets ont déjà été reçus. Une clé réutilisée avec un autre contenu renvoie 409.
- `DELETE /sessions/:id/photos/:photoId` : propriétaire uniquement, 204.

Limites : 4 photos par session, source JPEG de 2 Mio maximum, 24 millions de pixels maximum. Le serveur applique l’orientation EXIF, réduit le grand côté à 1 600 pixels sans agrandissement et réencode en JPEG sans EXIF/GPS. Le fichier stocké est limité à 1 Mio. Les formats invalides sont refusés (400), les fichiers trop lourds en 413. Le client prépare déjà des JPEG de 1 Mio maximum avant l’envoi. Le corps HTTP de cette seule route peut atteindre 3 Mio pour le base64 ; les autres routes restent limitées à 64 Kio.

Le reverse proxy devant l’API doit accepter des corps de requête de 3 Mio sur cette route (par exemple `client_max_body_size 3m` sous Nginx).

Stockage privé dans `laut-app/sessions/<session-id>/<identifiant-aléatoire>.jpg`, sans conserver le nom ou l’original. Les variables `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` sont lues uniquement par le backend et transmises par Docker Compose depuis `.env` à la racine. HTTPS utilise les autorités de confiance intégrées au client Rust, y compris dans l’image scratch. Aucun CORS S3 nécessaire : les uploads passent par l’API.

Migration `011_session_photos.sql`, ajoutée à la fin de la liste de `db.rs` : cette liste, et non le préfixe du fichier, détermine la version SQLite. Les suppressions de photos, sessions et comptes alimentent une file de nettoyage S3 persistante, traitée chaque minute et réessayée en cas d’indisponibilité. Les uploads interrompus ont une intention de nettoyage différée de 5 minutes pour éviter les objets orphelins. Les liens déjà délivrés restent utilisables au plus 5 minutes, ou jusqu’à la suppression physique de l’objet.

Cette fonctionnalité concerne les **sessions**. Les photos d’incidents restent à intégrer et ne doivent pas être placées dans les photos publiques d’une session.
