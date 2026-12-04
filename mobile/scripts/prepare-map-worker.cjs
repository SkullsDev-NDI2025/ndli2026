/** Expo Metro ne copie pas automatiquement le worker ESM de MapLibre GL JS. */
const fs = require('node:fs');
const path = require('node:path');

const packagePath = require.resolve('maplibre-gl/package.json');
const packageRoot = path.dirname(packagePath);
const { version } = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const output = path.join(__dirname, '../public/maps');
fs.mkdirSync(output, { recursive: true });
fs.copyFileSync(path.join(packageRoot, 'dist/maplibre-gl-worker.mjs'), path.join(output, `maplibre-gl-worker-${version}.mjs`));
fs.copyFileSync(path.join(packageRoot, 'LICENSE.txt'), path.join(output, 'LICENSE-maplibre-gl.txt'));
