#!/usr/bin/env bash
# Reaplica migrações e seed no ambiente em execução. Pode rodar quantas vezes quiser.
set -euo pipefail
. "$(dirname "$0")/project.sh"
docker compose run --rm setup
