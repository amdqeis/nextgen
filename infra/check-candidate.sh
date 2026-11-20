#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${PAAREDI_API_IMAGE:?Set PAAREDI_API_IMAGE}"
: "${PAAREDI_WEB_IMAGE:?Set PAAREDI_WEB_IMAGE}"
test_dir=$(mktemp -d)
token=$(openssl rand -hex 6)
project="paaredi-smoke-$token"
export PAAREDI_CADDY_NETWORK="$project-edge"
export PAAREDI_DB_PASSWORD="$(openssl rand -hex 24)"
export PAAREDI_TEST_PORT="${PAAREDI_TEST_PORT:-5174}"
export PUBLIC_APP_URL="http://127.0.0.1:$PAAREDI_TEST_PORT"
export DATABASE_URL="postgresql://paaredi:$PAAREDI_DB_PASSWORD@postgres:5432/paaredi"
export BOOTSTRAP_USERNAME=cloud-admin BOOTSTRAP_EMAIL=cloud-admin@example.test
export PAAREDI_TEST_ADMIN_PASSWORD_FILE="$test_dir/bootstrap-password"
export PAAREDI_TEST_ISOLATED=1 PAAREDI_TEST_ORIGIN="$PUBLIC_APP_URL"
openssl rand -hex 24 > "$PAAREDI_TEST_ADMIN_PASSWORD_FILE"
compose=(docker compose -p "$project" -f infra/compose.production.yml -f infra/compose.smoke.yml)
docker network create "$PAAREDI_CADDY_NETWORK" >/dev/null
cleanup() {
  "${compose[@]}" down --volumes >/dev/null
  docker network rm "$PAAREDI_CADDY_NETWORK" >/dev/null
  rm -rf -- "$test_dir"
}
trap cleanup EXIT
"${compose[@]}" up -d --wait --wait-timeout 120
"${compose[@]}" run --rm --no-deps -T -e BOOTSTRAP_USERNAME -e BOOTSTRAP_EMAIL api bootstrap < "$PAAREDI_TEST_ADMIN_PASSWORD_FILE"
if ! curl --noproxy 127.0.0.1 -fsS --retry 5 --retry-connrefused "$PUBLIC_APP_URL/api/v1/health/ready"; then
  curl --noproxy 127.0.0.1 -sS -D - -o /dev/null "$PUBLIC_APP_URL/api/v1/health/ready" || true
  "${compose[@]}" logs --tail 12 web api
  exit 1
fi
npm run test:e2e -- "$@"
"${compose[@]}" stop redis
test "$(curl --noproxy 127.0.0.1 -sS -o /dev/null -w '%{http_code}' --max-time 8 "$PUBLIC_APP_URL/api/v1/health/ready")" = 503
curl --noproxy 127.0.0.1 -fsS "$PUBLIC_APP_URL/api/v1/health/live" >/dev/null
"${compose[@]}" start redis
curl --noproxy 127.0.0.1 -fsS --retry 5 --retry-all-errors --max-time 8 "$PUBLIC_APP_URL/api/v1/health/ready" >/dev/null
