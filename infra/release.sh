#!/usr/bin/env bash
set -euo pipefail
umask 077

release_path=${1:?Expected deploy directory}
release_sha=${2:?Expected commit SHA}
api_image=${3:?Expected API image digest}
web_image=${4:?Expected web image digest}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$api_image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]]
[[ "$web_image" =~ ^ghcr\.io/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$ ]]
cd "$release_path"
exec 8>.release.lock
flock -x 8
[[ -f .env && -f "releases/$release_sha/compose.production.yml" ]]
candidate=".images-$release_sha.env"
printf 'PAAREDI_API_IMAGE=%s\nPAAREDI_WEB_IMAGE=%s\n' "$api_image" "$web_image" > "$candidate"
compose() {
  local revision=$1 image_file=$2
  shift 2
  docker compose -p paaredi-v2 --env-file .env --env-file "$image_file" \
    -f "releases/$revision/compose.production.yml" "$@"
}
probe() {
  curl --proto '=https' --fail --silent --show-error --max-time 10 --retry 4 \
    "$PAAREDI_SMOKE_URL/api/v1/health/ready" > /dev/null
  curl --proto '=https' --fail --silent --show-error --max-time 10 \
    "$PAAREDI_SMOKE_URL/" | grep -F 'id="app"' >/dev/null
  curl --proto '=https' --fail --silent --show-error --max-time 10 \
    "$PAAREDI_SMOKE_URL/api/v1/auth/session" | grep -F '"csrf_token"' >/dev/null
}
[[ "${PAAREDI_SMOKE_URL:?Expected candidate HTTPS origin}" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]
previous=
if [[ -f .active-release ]]; then
  previous=$(cat .active-release)
  [[ "$previous" =~ ^[0-9a-f]{40}$ && -f ".images-$previous.env" ]]
fi
compose "$release_sha" "$candidate" pull
compose "$release_sha" "$candidate" up -d --wait postgres redis
compose "$release_sha" "$candidate" run --rm --no-deps -T api migrate
if compose "$release_sha" "$candidate" up -d --wait --wait-timeout 120 && probe; then
  printf '%s\n' "$release_sha" > .active-release.tmp
  mv .active-release.tmp .active-release
  exit 0
fi
if [[ -n "$previous" && "$previous" != "$release_sha" ]]; then
  compose "$previous" ".images-$previous.env" up -d --wait --wait-timeout 120
  probe
else
  compose "$release_sha" "$candidate" stop web api
fi
exit 1
