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
- **Une eau mieux surveillée** : après chaque session, tu notes l'affluence et les vagues, et tu peux signaler un incident (eau sale, odeur, déchets, symptômes après la session).

Les données collectées sont transmises, agrégées et sans nom, à une association partenaire qui étudie les effets de la qualité de l'eau sur la santé des surfeurs. Lancement en France, conçu pour l'international.

---

## Architecture

```
laut/
├── apps/
│   ├── mobile/          # Expo + React Native (iOS, Android et web), expo-router
│   └── api/             # Node.js + Express + TypeScript
├── packages/
│   └── shared/          # Types et schémas de validation partagés entre l'app et l'API
├── db/
│   ├── migrations/      # Migrations SQL versionnées
│   └── seeds/           # Base de spots initiale
├── docs/
│   └── assets/          # Images du README
├── docker-compose.yml   # API + PostgreSQL, chacun dans son conteneur
├── .env.example
└── package.json         # Workspaces npm
```

| Brique | Rôle |
|---|---|
| `apps/mobile` | Une seule base de code pour iOS, Android et la version web |
| `apps/api` | API REST : comptes (e-mail et SSO), sessions, spots, avis, signalements |
| PostgreSQL | Conteneur séparé, avec l'extension PostGIS pour les recherches de spots par distance |
| Open-Meteo | Météo et données marines (houle, période, vent). Gratuit, sans clé d'API, attribution obligatoire (CC BY 4.0) |

Hébergement auto-géré sur serveur physique, via Docker Compose. Pas de mode hors ligne pour l'instant.

---

## Démarrer en local

**Prérequis** : Node.js 22, Docker et Docker Compose, et l'app Expo Go sur ton téléphone (ou un simulateur iOS ou Android).

```bash
# 1. Récupérer le projet
git clone <url-du-repo> laut
cd laut

# 2. Variables d'environnement
cp .env.example .env

# 3. Base de données
docker compose up -d db

# 4. Dépendances
npm install

# 5. Schéma et spots de départ
npm run db:migrate
npm run db:seed

# 6. Lancer l'API (http://localhost:3000)
npm run dev:api

# 7. Lancer l'app (dans un autre terminal)
npm run dev:mobile
```

Pour l'app, scanne le QR code avec Expo Go, ou appuie sur `w` pour ouvrir la version web dans le navigateur.

Pour lancer toute la stack en conteneurs (API et base) :

```bash
docker compose up --build
```
