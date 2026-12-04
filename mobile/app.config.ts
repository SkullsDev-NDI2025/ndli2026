/**
 * Configuration Expo par variante (même schéma que footin / kanzun) :
 * EXPO_PUBLIC_ENV_NAME = development | preview | production, lu depuis .env.<variante>
 * (chargé automatiquement par Expo CLI, ou par dotenvx dans les scripts de build).
 * Chaque variante a son propre identifiant : les trois apps peuvent coexister sur un téléphone.
 */
import type { ExpoConfig } from "expo/config"

type EnvName = "development" | "preview" | "production"

export const envname = getEnvname()
const appId = getUniqueIdentifier()
const appName = getAppName()

const LOCATION_PERMISSION =
  "Ta position sert à trouver les spots autour de toi et à ajouter un spot manquant."

export default (): ExpoConfig => ({
  name: appName,
  slug: "laut", // doit correspondre au slug du projet EAS
  version: require("./package.json").version,
  scheme: appId,
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: appId,
    // Signature pour installer sur un iPhone branché (APPLE_TEAM_ID dans .env.local).
    appleTeamId: process.env.APPLE_TEAM_ID,
    supportsTablet: false,
    icon: "./assets/images/icon.png",
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: appId,
    // Numéro croissant fourni par la CI (numéro de run) : Android refuse
    // d'installer un APK dont le versionCode est <= à celui déjà installé.
    versionCode: getVersionCode(),
    adaptiveIcon: {
      backgroundColor: "#B7DEE7",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: "single",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    ["expo-image-picker", {
      photosPermission: "Choisis les photos à ajouter à ta session de surf.",
      cameraPermission: false,
      microphonePermission: false,
    }],
    "@maplibre/maplibre-react-native",
    ["expo-dev-client", { launchMode: "most-recent" }],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#FAF9F5",
        image: "./assets/images/splash-icon.png",
        imageWidth: 76,
      },
    ],
    ["expo-location", { locationWhenInUsePermission: LOCATION_PERMISSION }],
    // Signature release par keystore (CI) ; voir plugins/withAndroidSigning.js.
    "./plugins/withAndroidSigning",
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  runtimeVersion: {
    policy: "appVersion",
  },
  extra: {
    eas: {
      projectId: "5b9f3c21-09e0-43d6-b57e-185bef1b0798",
    },
  },
  updates: {
    url: "https://u.expo.dev/5b9f3c21-09e0-43d6-b57e-185bef1b0798",
  },
})

function getEnvname(): EnvName {
  const name = process.env.EXPO_PUBLIC_ENV_NAME
  if (name !== "development" && name !== "preview" && name !== "production") {
    throw new Error(
      `EXPO_PUBLIC_ENV_NAME est obligatoire (development | preview | production), reçu : ${name ?? "rien"}`,
    )
  }
  return name
}

function getAppName() {
  if (envname === "development") return "Laut (Dev)"
  if (envname === "preview") return "Laut (Preview)"
  return "Laut"
}

function getVersionCode(): number {
  const raw = process.env.ANDROID_VERSION_CODE
  if (!raw) return 1
  const code = Number(raw)
  if (!Number.isInteger(code) || code < 1) {
    throw new Error(`ANDROID_VERSION_CODE invalide : ${raw}`)
  }
  return code
}

function getUniqueIdentifier() {
  if (envname === "development") return "fr.ndli2026.surf.dev"
  if (envname === "preview") return "fr.ndli2026.surf.preview"
  return "fr.ndli2026.surf"
}
