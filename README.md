<p align="center">
  <img src="docs/assets/logo.png" width="96" height="96" alt="Icône de l'app Laut">
</p>

<h1 align="center">Laut</h1>

<p align="center">
  <img src="docs/assets/banner.jpg" alt="Écrans de l'app Laut : log d'une session, météo du spot favori, prévisions de houle">
</p>

---

## L'app

Laut est une app mobile et web pour logger ses sessions de surf, simple comme un carnet et plus sympa que Strava.

- **Ton spot, avant d'y aller** : houle, période, vent, marée et température de l'eau sur ton spot favori.
- **Tes sessions, avec tes potes** : log en deux étapes, photos, potes tagués, shakas. Pas de classement.
- **Une eau mieux surveillée** : après chaque session, tu notes l'affluence et les vagues, et tu peux signaler un incident.

Les données collectées sont transmises, agrégées et sans nom, à une association partenaire qui étudie les effets de la qualité de l'eau sur la santé des surfeurs. Lancement en France, conçu pour l'international.

---

## Architecture

```
ndli2026/
├── mobile/                  # Expo SDK 58 + React Native (iOS, Android, web), Expo Router
│   ├── src/app/             # routes : un fichier = un écran
│   ├── src/api/             # client HTTP typé
│   ├── src/components/      # UI partagée
│   └── Dockerfile           # export web statique (static-web-server)
├── backend/                 # API Rust : tiny_http + rusqlite, binaire statique
│   ├── src/                 # serveur, routeur, handlers
│   ├── migrations/          # schéma SQLite et spots, appliqués au démarrage
│   ├── api.md               # référence complète de l'API
│   └── Dockerfile
├── docs/assets/             # images du README
├── docker-compose.yml       # dev : API (8080) + web (8081)
├── docker-compose.prod.yml  # prod : images publiées sur ghcr.io
└── specs.txt                # brief produit
```

| Brique | Rôle |
|---|---|
| `mobile` | Une seule base de code pour iOS, Android et le web (Expo Router, TypeScript) |
| `backend` | API REST JSON : comptes (session Bearer ou cookie), sessions, spots, avis, suivi santé, shakas et commentaires, statistiques anonymisées |
| Open-Meteo | Météo et données marines appelées **directement par l'app** (houle, période, vent, température). Gratuit, sans clé d'API, attribution CC BY 4.0 |
| OpenStreetMap | Spots français importés (licence ODbL, attribution « © les contributeurs OpenStreetMap ») |

Hébergement auto-géré sur serveur physique, via Docker Compose. L'API stocke tout dans un fichier SQLite (volume Docker) ; les migrations sont intégrées au binaire et appliquées à chaque démarrage.

---

## Démarrer en local

**Prérequis** : Docker et Docker Compose ; Node.js 22, 24 ou 26 (pas 25) et Yarn 1 pour l'app ; Xcode ou Android Studio pour un simulateur natif (ou un navigateur pour le web). Le backend tourne dans Docker ; un outil Rust (`cargo`) n'est nécessaire que pour le lancer ou le tester hors conteneur.

```bash
# 1. Récupérer le projet
git clone <url-du-repo> ndli2026
cd ndli2026

# 2. API + base de données (migrations et spots au démarrage)
docker compose up -d --build api
curl localhost:8080/health   # {"ok":true}

# 3. App mobile (development build, pas Expo Go)
cd mobile
yarn install
yarn ios        # simulateur iOS ; ou yarn android
# ou version web : yarn web (http://localhost:8081)
```

Le web appelle l'API sur `http://localhost:8080` (défini dans `mobile/.env.development`). Sur un téléphone physique, l'app déduit l'adresse de l'API depuis Metro ; pour forcer une autre adresse, mettre `EXPO_PUBLIC_API_URL` dans `mobile/.env.local`.

Pour lancer toute la stack en conteneurs (API et web) :

```bash
docker compose up --build
# API : http://localhost:8080 — web : http://localhost:8081
```

### Configuration

Sans stockage de photos, les valeurs par défaut de `docker-compose.yml` suffisent en développement, sans `.env` à la racine.

Pour les photos de session, ajouter à ce `.env` racine les variables `S3_ENDPOINT`,
`S3_REGION`, `S3_BUCKET=laut-app`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` et
`S3_FORCE_PATH_STYLE=true`. Docker Compose les transmet uniquement à l’API ; ce
fichier est exclu de Git. Voir les [routes et limites des photos](backend/api.md#photos-de-session).

| Service | Variable | Défaut |
|---|---|---|
| API | `DATABASE_PATH` | `/data/surf.db` |
| API | `PORT` / `WORKERS` | `8080` / `4` |
| API | `CORS_ORIGINS` | `http://localhost:8081` |
| API | `COOKIE_SECURE` | `false` en dev, `true` en prod |
| App | `EXPO_PUBLIC_ENV_NAME` | `development` (dans `.env.development`) |
| App | `EXPO_PUBLIC_API_URL` | adresse de Metro en dev natif, sinon `http://localhost:8080` |
| App | `EXPO_PUBLIC_WEB_API_URL` | `http://localhost:8080` sur le web |

Les valeurs propres à la machine vont dans `mobile/.env.local` (non versionné).

Pour lancer l'API sans Docker (Rust requis) : `cd backend && cargo run`, avec une base locale `surf.db` par défaut.

---

## Vérifier

```bash
cd backend && cargo test
cd mobile && yarn typecheck && yarn lint && npx expo-doctor
```

---

## Déploiement

Les workflows GitHub Actions publient deux images multi-arch sur `ghcr.io/skullsdev-ndi2025/` :

- `ndli2026` : API, à chaque push sur `main` et sur les tags `v*` ;
- `ndli2026-web` : export web, à chaque changement dans `mobile/`.

En production :

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Renseigner `IMAGE_TAG` et `CORS_ORIGINS`, et garder `COOKIE_SECURE=true` derrière HTTPS. Les builds mobiles passent par EAS (`mobile/eas.json`, profils development / preview / production) ; un APK Android de production signé est aussi construit par la CI à chaque push sur `main` et à chaque release publiée, et attaché aux fichiers de cette release.

---

## Documentation

- [`backend/api.md`](backend/api.md) : référence complète de l'API (routes, objets, erreurs, authentification).
- [`mobile/README.md`](mobile/README.md) : détails de l'app Expo (structure, variables d'environnement, builds).
- [`specs.txt`](specs.txt) : brief produit initial.


## Assistant IA (MCP)

Laut expose cinq outils MCP via `/mcp` dans le même backend : spots, carnet,
statistiques, préparation et ajout de session. Les accès dédiés se créent depuis
**Profil → Réglages → Connecter une IA**. Toute création exige une validation humaine
sur le site. Le [guide MCP](docs/MCP.md) contient les configurations HTTP/stdio,
le scénario de démonstration et les contrôles de sécurité.
