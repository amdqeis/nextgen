FROM node:24-alpine AS web-build

WORKDIR /src

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json

RUN npm ci --no-audit --no-fund

COPY apps/web/ apps/web/

RUN npm run build --workspace apps/web


FROM rust:1.95.0-bookworm AS api-build

WORKDIR /app

COPY Cargo.toml Cargo.lock rust-toolchain.toml ./
COPY apps/api/ apps/api/

RUN cargo build --workspace --locked --release


FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx-light \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/nginx/sites-enabled/default \
    && groupadd -g 10001 appuser \
    && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin appuser \
    && install -d -o 10001 -g 10001 -m 700 /var/lib/paaredi/snapshots

WORKDIR /app

COPY --from=api-build /app/target/release/paaredi-api /usr/local/bin/paaredi-api
COPY --from=web-build /src/apps/web/dist /srv

RUN printf '%s\n' \
    'server {' \
    '    listen 8081;' \
    '    server_name _;' \
    '    client_max_body_size 26m;' \
    '' \
    '    set_real_ip_from 172.16.0.0/12;' \
    '    set_real_ip_from 10.0.0.0/8;' \
    '    set_real_ip_from 192.168.0.0/16;' \
    '    real_ip_header X-Forwarded-For;' \
    '    real_ip_recursive on;' \
    '' \
    '    add_header X-Content-Type-Options "nosniff" always;' \
    '    add_header Referrer-Policy "no-referrer" always;' \
    '    add_header X-Frame-Options "DENY" always;' \
    '' \
    '    location /api/v1/ {' \
    '        proxy_pass http://127.0.0.1:8080;' \
    '        proxy_http_version 1.1;' \
    '        proxy_set_header Host $http_host;' \
    '        proxy_set_header X-Paaredi-Client-IP $remote_addr;' \
    '    }' \
    '' \
    '    location /assets/ {' \
    '        root /srv;' \
    '        expires 1y;' \
    '        try_files $uri =404;' \
    '    }' \
    '' \
    '    location / {' \
    '        root /srv;' \
    '        expires -1;' \
    '        try_files $uri $uri/ /index.html;' \
    '    }' \
    '}' > /etc/nginx/conf.d/default.conf

RUN printf '%s\n' \
    '#!/usr/bin/env bash' \
    'set -euo pipefail' \
    '' \
    'pids=()' \
    'cleanup() {' \
    '  local pid' \
    '  for pid in "${pids[@]}"; do' \
    '    kill -TERM "$pid" 2>/dev/null || true' \
    '  done' \
    '  for pid in "${pids[@]}"; do' \
    '    wait "$pid" 2>/dev/null || true' \
    '  done' \
    '}' \
    'trap cleanup EXIT INT TERM' \
    '' \
    'setpriv --reuid=10001 --regid=10001 --clear-groups /usr/local/bin/paaredi-api &' \
    'pids+=("$!")' \
    '' \
    'nginx -g "daemon off;" &' \
    'pids+=("$!")' \
    '' \
    'wait -n "${pids[@]}"' > /usr/local/bin/docker-entrypoint.sh \
    && chmod 755 /usr/local/bin/docker-entrypoint.sh

ENV BIND_ADDR=0.0.0.0:8080 \
    SNAPSHOT_DIR=/var/lib/paaredi/snapshots

EXPOSE 8080 8081

HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD ["paaredi-api", "healthcheck"]

CMD ["/usr/local/bin/docker-entrypoint.sh"]
