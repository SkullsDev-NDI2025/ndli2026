# App mobile (Expo)

App iOS, Android et web du suivi de sessions de surf : Expo SDK 58, Expo Router, TypeScript. Elle consomme l’API décrite dans [`../backend/api.md`](../backend/api.md).

## Prérequis

- **Node 22, 24 ou 26.** Node 25 n’est pas pris en charge par Expo. La version de référence est dans `.nvmrc` (24).
- **Yarn 1** (`yarn install`). Pour ajouter un paquet, toujours passer par `npx expo install <paquet>` : il choisit la version compatible avec le SDK et utilise yarn.
- L’API qui tourne : `docker compose up -d --build api` à la racine du dépôt (ou toute la stack avec `docker compose up -d --build`).

## Lancer

C’est un _development build_ (pas Expo Go) : il faut compiler l’app native une fois, puis on itère sur le JavaScript.

```sh
yarn install
npx expo run:ios        # simulateur iOS (Xcode requis), compile puis lance Metro
npx expo run:android    # émulateur Android (Android Studio requis)
npx expo start --web    # version web, sur http://localhost:8081
```

Recompiler (`npx expo prebuild --clean` puis `run:ios` / `run:android`) après avoir ajouté un module natif ou modifié `app.config.ts`. Les dossiers `ios/` et `android/` sont générés (_Continuous Native Generation_) : ne pas les modifier à la main ni les versionner.

Si iOS signale `MapLibre/MapLibre.h file not found`, régénérer le projet avant de relancer la compilation :

```sh
EXPO_PUBLIC_ENV_NAME=development npx expo prebuild --platform ios
yarn ios
```

Le plugin MapLibre ajoute `$MLRN.post_install(installer)` au Podfile généré. Cette étape rattache le SDK iOS MapLibre via Swift Package Manager ; une simple relance de `run:ios` sur un ancien projet natif ne l’ajoute pas.

### Téléphone physique

En développement natif, l’app déduit l’adresse de l’API depuis l’hôte de Metro
(port 8080) : rien à configurer, même quand le réseau change. Pour forcer une
autre adresse (API sur une autre machine, tunnel…), mettre dans `.env.local`
(non versionné) :

```sh
EXPO_PUBLIC_API_URL=http://192.168.1.20:8080
```

Sur le web en développement, `EXPO_PUBLIC_WEB_API_URL=http://localhost:8080`
est défini dans `.env.development` et prend la priorité sur cette IP.
Ouvrir le frontend sur `http://localhost:8081` : page et API doivent utiliser
le même hôte pour le cookie de session `HttpOnly; SameSite=Lax`.
Pour un autre environnement web, surcharger `EXPO_PUBLIC_WEB_API_URL` dans
`.env.local` et autoriser l’origine exacte de la page dans `CORS_ORIGINS` côté API.
Redémarrer Metro après un changement de variables d’environnement.

## APK de production (CI)

`.github/workflows/build-mobile.yaml` construit un APK `arm64-v8a` signé à chaque push sur `main` (si `mobile/` change) et à chaque release publiée ; sur une release il est attaché aux fichiers de la release, sinon il reste un artifact Actions (conservé 30 jours).

La signature est injectée par [`plugins/withAndroidSigning.js`](plugins/withAndroidSigning.js) : sans `ANDROID_KEYSTORE_PATH`, la release reste signée avec la clé debug. Pour un build local signé :

```sh
export ANDROID_KEYSTORE_PATH=/chemin/vers/upload.jks
export ANDROID_KEYSTORE_PASSWORD=...
export ANDROID_KEY_ALIAS=upload
export ANDROID_KEY_PASSWORD=...
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
```

Secrets GitHub attendus : `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Le `versionCode` vient de `ANDROID_VERSION_CODE` (numéro de run en CI) et doit toujours augmenter, sinon Android refuse d'installer l'APK par-dessus le précédent.

## Vérifier

```sh
yarn typecheck          # tsc --noEmit
npx expo lint
npx expo-doctor
```

## Organisation

```
src/
├── app/                  # routes Expo Router (un fichier = un écran)
│   ├── _layout.tsx       # polices, session, garde d’accès (auth ↔ onboarding ↔ app)
│   ├── index.web.tsx     # landing publique (/), /app ouvre l’app
│   ├── app.tsx           # entrée : redirige vers welcome, onboarding ou home
│   ├── (auth)/           # welcome, connexion, inscription (e-mail + consentement santé)
│   ├── onboarding/       # choix du spot favori → partage des données
│   └── (app)/
│       ├── (tabs)/       # home (feed), new (ouvre le log), profile
│       ├── log/          # modale de log : durée → potes et détails → avis
│       ├── sessions/[id] # détail d’une session
│       ├── spots/        # météo d’un spot et carte des spots proches, choix du favori
│       ├── health/[id]   # signalement santé
│       └── friends.tsx   # recherche de potes
├── api/                  # client HTTP typé (voir backend/api.md)
├── auth/session.tsx      # session : Bearer + SecureStore (natif), cookie HttpOnly (web)
├── components/           # UI partagée (thème du canvas de design)
├── lib/                  # mise en forme, météo Open-Meteo, brouillon du log, requêtes
└── theme.ts              # couleurs et polices du design system
```

## Points à connaître

- **Authentification.** Sur iOS et Android, le jeton est gardé dans SecureStore (Keychain / Keystore). Sur le web, l’API pose un cookie HttpOnly, et rien n’est stocké en JavaScript.
- **Météo.** L’app appelle Open-Meteo directement, avec un cache de 15 min. La licence CC BY 4.0 impose d’afficher « Données météo : Open-Meteo.com » sous chaque donnée météo. La marée est une estimation du modèle, peu précise près des côtes. Le passage côté backend (cache partagé) est prévu.
- **Design.** Couleurs, polices (Funnel Display / Funnel Sans) et images aériennes viennent du canvas « App surf : design ». Les couleurs oklch y sont converties en hex dans `src/theme.ts`.
- **Carte des spots.** MapLibre affiche les données OpenStreetMap d’OpenFreeMap, sans clé API. Le style commun `assets/maps/laut.json` conserve l’eau, les routes et les lieux et ne charge aucune couche de végétation ou de relief. Les attributions restent visibles. Le module natif `@maplibre/maplibre-react-native` demande une nouvelle compilation Android/iOS ; les anciens binaires proposent d’ouvrir la carte externe. La version passe à `1.0.1` pour séparer ce nouveau binaire des mises à jour du runtime `1.0.0` (`runtimeVersion: appVersion`). Sur le web, `postinstall` prépare automatiquement le worker MapLibre dans `public/maps/` ; après une installation avec `--ignore-scripts`, lancer `node scripts/prepare-map-worker.cjs` avant l’export web.
- **Notifications.** La cloche du Feed affiche le nombre de notifications non lues. Le centre permet de consulter les nouveaux abonnés, shakas, commentaires, tags et rappels santé, puis de marquer une notification ou toutes comme lues. Les rappels sont calculés à l’ouverture, à J+1 et J+2/J+3 (jours UTC) avec consentement santé ; aucun push n’est envoyé. Le compteur est rechargé au retour sur le Feed et au tirage manuel.
- **Pas encore fait :** photos de session et notifications push.

Les commentaires s’ouvrent dans une feuille native Expo Router (`formSheet`,
positions 55 % et 90 %, poignée native). La saisie et le bouton d’envoi restent
hors de la liste défilante ; `KeyboardAvoidingView` ajuste le pied sur iOS.
Aucune bibliothèque de bottom sheet supplémentaire n’est utilisée.

### Photos de session

Le Log permet de choisir jusqu’à 4 photos, de voir leurs aperçus et de les retirer avant validation. La fiche de session affiche une galerie avec agrandissement ; son propriétaire peut ajouter et supprimer des photos. Les envois interrompus peuvent être réessayés sans dupliquer les images déjà enregistrées.

`expo-image-picker` et `expo-image-manipulator` préparent des JPEG de 1 600 px maximum et de 1 Mio maximum, séquentiellement pour limiter la mémoire. L’API vérifie et réencode les images avant de les stocker dans RustFS. Les photos suivent la visibilité de la session.

La version `1.0.2` ajoute ces modules natifs : reconstruire le development build (`EXPO_PUBLIC_ENV_NAME=development npx expo prebuild --platform ios`, puis `yarn ios --device`, ou l’équivalent Android). Le runtime basé sur la version de l’app évite d’envoyer ces modules aux anciens binaires par mise à jour OTA. Les clés S3 restent dans le `.env` racine, jamais dans l’app.
