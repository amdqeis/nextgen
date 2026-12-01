#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

if [[ -f .env ]]; then
  set -a
  source ./.env
  set +a
fi
: "${DATABASE_URL:?Salin .env.example ke .env dan isi DATABASE_URL.}"
: "${REDIS_URL:?Isi REDIS_URL di .env.}"
export DATABASE_URL REDIS_URL

web_port="${PAAREDI_WEB_PORT:-5173}"
export BIND_ADDR="${BIND_ADDR:-127.0.0.1:8080}"
export API_PROXY_TARGET="${API_PROXY_TARGET:-http://$BIND_ADDR}"
export PUBLIC_APP_URL="${PUBLIC_APP_URL:-http://127.0.0.1:$web_port}"
export SNAPSHOT_DIR="${SNAPSHOT_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/paaredi/snapshots}"
mkdir -p -- "$SNAPSHOT_DIR"

for program in cargo npm; do
  if ! command -v "$program" >/dev/null; then
    printf '%s tidak ditemukan.\n' "$program" >&2
    exit 1
  fi
done
if [[ ! -x node_modules/.bin/vite ]]; then
  npm ci
fi

# Stop the full process groups, including npm's Vite child process.
set -m
service_pids=()
cleanup() {
  local pid
  for pid in "${service_pids[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  for pid in "${service_pids[@]}"; do
    wait "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cargo run --locked -p paaredi-api &
service_pids+=("$!")
npm run dev --workspace apps/web -- --host 127.0.0.1 --port "$web_port" --strictPort &
service_pids+=("$!")
wait -n "${service_pids[@]}"
