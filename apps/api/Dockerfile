FROM rust:1.95.0-bookworm AS build

WORKDIR /app

COPY Cargo.toml ./
COPY migrations ./migrations
COPY src ./src

RUN cargo build --release

FROM debian:bookworm-slim

WORKDIR /app

RUN groupadd -g 10001 appuser \
    && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin appuser \
    && install -d -o 10001 -g 10001 -m 700 /var/lib/paaredi/snapshots

COPY --from=build /app/target/release/paaredi-api /usr/local/bin/paaredi-api

USER 10001:10001

ENV BIND_ADDR=0.0.0.0:8080 \
    SNAPSHOT_DIR=/var/lib/paaredi/snapshots

EXPOSE 8080

CMD ["paaredi-api"]
