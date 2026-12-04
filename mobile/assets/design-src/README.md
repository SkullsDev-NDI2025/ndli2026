SVG d'origine du canvas « App surf : design ».
Leurs filtres (feTurbulence, feDisplacementMap) ne sont pas rendus par iOS/Android :
les images de l'app (assets/images/*.jpg, lit.png) en sont des rendus Chrome.
Pour régénérer : rendre le SVG dans Chrome headless (1200x1320 pour les ciels, 480x480 pour lit).

`logo.svg` reprend le carré du header de la landing : le coin supérieur gauche
de la texture `lit.svg`, cadré sur 36 × 36 (le fond du header mesure 480 × 480).
Le rendre en PNG opaque 1024 × 1024 dans Chrome, puis exécuter
`node scripts/generate-icons.cjs /chemin/vers/le-rendu.png` depuis `mobile/`.
Le script produit les icônes iOS/Android, la variante Android monochrome,
le favicon et le logo du splash. Sans argument, il réutilise `assets/images/icon.png`.
Les coins arrondis sont appliqués par le système sur mobile et intégrés au favicon/splash.

La référence actuelle est `App surf design-project (1).zip` (4 décembre 2026).
`shaka.svg` contient le nouveau pictogramme de `Main.dc.html`, `SessionPote.dc.html`
et `Systeme.dc.html` : même tracé et rotation −12° dans `src/components/icon.tsx`.
L'avis après le log porte sur l'affluence et les vagues ; les incidents ont leur
propre parcours privé. Les pièces jointes restent reportées, sans upload ni module photo.
