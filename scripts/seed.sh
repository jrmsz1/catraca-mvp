#!/usr/bin/env bash
# Reaplica migrações e seed no ambiente em execução. Pode rodar quantas vezes quiser.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose run --rm setup
