#!/usr/bin/env bash
# Encerra tudo que up.sh iniciou. Os dados ficam no volume; use --purge para apagá-los.
set -euo pipefail
. "$(dirname "$0")/project.sh"

case "${1:-}" in
  "") docker compose down --remove-orphans ;;
  --purge) docker compose down --remove-orphans --volumes ;;
  *) echo "uso: $0 [--purge]" >&2; exit 2 ;;
esac
