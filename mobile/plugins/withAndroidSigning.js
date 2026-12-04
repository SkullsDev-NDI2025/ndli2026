/**
 * Signe l'APK de release avec une keystore fournie par l'environnement
 * (voir `.github/workflows/build-mobile.yaml`).
 *
 * Le projet natif est régénéré à chaque `expo prebuild` : la configuration de
 * signature est donc injectée ici plutôt que dans `android/app/build.gradle`,
 * qui n'est pas versionné.
 *
 * Variables lues par Gradle :
 *   ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS,
 *   ANDROID_KEY_PASSWORD.
 *
 * Sans ANDROID_KEYSTORE_PATH (build local), le comportement reste celui
 * d'Expo : la release est signée avec la keystore debug.
 */
const { withAppBuildGradle } = require("expo/config-plugins")

const RELEASE_SIGNING_CONFIG = `        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
`

// Commentaire du template React Native juste avant la signature debug du build release.
const RELEASE_BUILD_TYPE =
  /(\/\/ Caution! In production, you need to generate your own keystore file\.\r?\n[ \t]*\/\/ see https:\/\/reactnative\.dev\/docs\/signed-apk-android\.\r?\n)([ \t]*)signingConfig signingConfigs\.debug/

const withAndroidSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents
    if (contents.includes("ANDROID_KEYSTORE_PATH")) {
      return cfg
    }

    if (!/(signingConfigs\s*\{\r?\n)/.test(contents)) {
      throw new Error(
        "withAndroidSigning: bloc `signingConfigs` introuvable dans android/app/build.gradle",
      )
    }
    contents = contents.replace(
      /(signingConfigs\s*\{\r?\n)/,
      `$1${RELEASE_SIGNING_CONFIG}`,
    )

    if (!RELEASE_BUILD_TYPE.test(contents)) {
      throw new Error(
        "withAndroidSigning: impossible de trouver `signingConfig signingConfigs.debug` dans le buildType release",
      )
    }
    contents = contents.replace(RELEASE_BUILD_TYPE, (_match, comments, indent) =>
      [
        comments.replace(/\r?\n$/, ""),
        `${indent}if (System.getenv("ANDROID_KEYSTORE_PATH")) {`,
        `${indent}    signingConfig signingConfigs.release`,
        `${indent}} else {`,
        `${indent}    signingConfig signingConfigs.debug`,
        `${indent}}`,
      ].join("\n"),
    )

    cfg.modResults.contents = contents
    return cfg
  })

module.exports = withAndroidSigning
