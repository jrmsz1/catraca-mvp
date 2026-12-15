#!/usr/bin/env bash
# Constrói e sobe o produto completo; só retorna 0 com todos os serviços saudáveis e a seed carregada.
set -euo pipefail
. "$(dirname "$0")/project.sh"

if ! docker compose up --detach --build --wait --wait-timeout 180; then
  echo "Falha na subida. Últimos logs:" >&2
  docker compose logs --tail 40 >&2 || true
  exit 1
fi
echo "Catraca no ar: $(web_url)"
