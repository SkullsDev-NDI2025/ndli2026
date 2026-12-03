# --- build : binaire statique musl (SQLite inclus), optimisé taille, compressé UPX ---
FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev upx
WORKDIR /src

# Cache des dépendances (dont la compilation de SQLite) : on compile d'abord un main vide.
COPY Cargo.toml Cargo.lock* ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs \
    && cargo build --release && rm -rf src

COPY migrations migrations
COPY src src
RUN touch src/main.rs && cargo build --release \
    && upx --best --lzma target/release/surf-api \
    && mkdir /data

# --- runtime : le binaire et un dossier pour la base ---
FROM scratch
COPY --from=build /src/target/release/surf-api /surf-api
COPY --from=build --chown=65534:65534 /data /data
USER 65534:65534
ENV DATABASE_PATH=/data/surf.db
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/surf-api"]
