# syntax=docker/dockerfile:1.7

# --- build : export statique Expo web (dist/) ---
# Node 24 = version de référence (.nvmrc). Debian slim plutôt qu'Alpine : certaines
# dépendances natives de Metro/Expo ont des binaires précompilés glibc.
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV CI=1 EXPO_NO_TELEMETRY=1

# Cache des dépendances : seule cette couche est reconstruite quand le code change.
COPY package.json yarn.lock ./
# Script lancé par le postinstall (copie du worker MapLibre dans public/maps).
COPY scripts ./scripts
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn \
    yarn install --frozen-lockfile --non-interactive --network-timeout 600000

COPY . .

# Valeurs inlinées dans le bundle JS au build. .env.production n'est pas versionné :
# tout ce dont le web a besoin vient de ces build args.
# EXPO_PUBLIC_ENV_NAME est obligatoire (app.config.ts lève une erreur sinon).
ARG EXPO_PUBLIC_ENV_NAME=production
ARG EXPO_PUBLIC_API_URL
ENV NODE_ENV=production \
    EXPO_PUBLIC_ENV_NAME=${EXPO_PUBLIC_ENV_NAME} \
    EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL}

RUN ./node_modules/.bin/expo export --platform web --output-dir /out

# --- runtime : scratch + static-web-server (binaire statique, sans shell ni libc) ---
# Servir le SPA (web.output: 'single') : fallback vers index.html pour les routes
# Expo Router, compression gzip/brotli/zstd à la volée.
FROM joseluisq/static-web-server:2 AS sws

FROM scratch
COPY --from=sws /static-web-server /static-web-server
COPY --from=build /out /public

USER 65534:65534
EXPOSE 8080
ENTRYPOINT ["/static-web-server", \
    "--host", "0.0.0.0", \
    "--port", "8080", \
    "--root", "/public", \
    "--page-fallback", "/public/index.html", \
    "--security-headers", \
    "--log-level", "warn"]
