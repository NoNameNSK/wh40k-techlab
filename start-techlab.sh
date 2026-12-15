#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
docker compose version >/dev/null || { echo 'Install Docker with the Compose plugin.' >&2; exit 1; }
docker info >/dev/null || { echo 'Start Docker and check access to its daemon.' >&2; exit 1; }
docker compose -f compose.portable.yaml up --build -d --wait --wait-timeout 120
printf 'NadvalCyberFly: http://%s\n' "$(docker compose -f compose.portable.yaml port app 4233)"
